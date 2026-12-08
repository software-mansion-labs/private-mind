import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import * as executorch from 'react-native-executorch';
import * as executorchLlm from 'react-native-executorch/llm';
import * as gated from '../utils/gatedExecutorch';

jest.mock('@dr.pogodin/react-native-fs', () => ({
  ...jest.requireActual('../__mocks__/react-native-fs'),
  readFile: jest.fn(),
}));

const REPO_ROOT = path.resolve(__dirname, '..');
const GATE_FILE = 'utils/gatedExecutorch.ts';
const SKIPPED_DIRS = new Set([
  '.claude',
  '.git',
  '__mocks__',
  '__tests__',
  'android',
  'ios',
  'node_modules',
  'scripts',
]);
const SCANNED_CALLERS = [
  'app/_layout.tsx',
  'components/chat-screen/ChatSpeechInput.tsx',
  'context/VectorStoreContext.tsx',
  'store/customVoiceStore.ts',
  'store/readAloudStore.ts',
  'store/sttStore.ts',
  'utils/lfmEmbeddings.ts',
  'utils/llmEngine.ts',
];
const EXECUTORCH_ENTRY = /^react-native-executorch(\/[a-z]+)?$/;
const EXECUTORCH_JSI_GLOBAL = '__rnexecutorch_jsi__';

const NAMES_THAT_BUILD_NO_MODULE = new Set([
  'REVERB_FRAME_RATE',
  'ResourceFetcher',
  'ResourceFetcherUtils',
  'RnExecutorchErrorCode',
  'WHISPER_SAMPLE_RATE_HZ',
  'createChatPreprocessor',
  'initExecutorch',
  'models',
  'parseTokenizerConfig',
  'speech',
  'wrapAsync',
]);

const ARMV80_CPUINFO =
  'processor\t: 0\nFeatures\t: fp asimd evtstrm aes pmull sha1 sha2 crc32 cpuid\n';
const ARMV82_CPUINFO =
  'processor\t: 0\nFeatures\t: fp asimd evtstrm aes pmull sha1 sha2 crc32 atomics cpuid\n';

interface ExecutorchUse {
  entry: string;
  binding: string;
}

const sourceFiles = (dir: string): string[] =>
  fs
    .readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        return SKIPPED_DIRS.has(entry.name) ? [] : sourceFiles(relative);
      }
      return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')
        ? [relative]
        : [];
    });

const executorchEntry = (node: ts.Node): string | null =>
  ts.isStringLiteralLike(node) && EXECUTORCH_ENTRY.test(node.text)
    ? node.text
    : null;

const importBindings = (node: ts.ImportDeclaration): string[] => {
  const clause = node.importClause;
  if (!clause || clause.isTypeOnly) return [];
  const bindings = clause.name ? ['default import'] : [];
  const named = clause.namedBindings;
  if (named && ts.isNamespaceImport(named)) return [...bindings, '* as'];
  if (!named) return bindings;
  return [
    ...bindings,
    ...named.elements
      .filter((element) => !element.isTypeOnly)
      .map((element) => (element.propertyName ?? element.name).text),
  ];
};

const exportBindings = (node: ts.ExportDeclaration): string[] => {
  if (node.isTypeOnly) return [];
  const clause = node.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return ['export *'];
  return clause.elements
    .filter((element) => !element.isTypeOnly)
    .map((element) => (element.propertyName ?? element.name).text);
};

const isRequireOrDynamicImport = (node: ts.CallExpression) =>
  node.expression.kind === ts.SyntaxKind.ImportKeyword ||
  (ts.isIdentifier(node.expression) && node.expression.text === 'require') ||
  (ts.isPropertyAccessExpression(node.expression) &&
    node.expression.name.text === 'requireActual');

const executorchUses = (fileName: string, source: string): ExecutorchUse[] => {
  const uses: ExecutorchUse[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      const entry = executorchEntry(node.moduleSpecifier);
      if (entry) {
        for (const binding of importBindings(node))
          uses.push({ entry, binding });
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const entry = executorchEntry(node.moduleSpecifier);
      if (entry) {
        for (const binding of exportBindings(node))
          uses.push({ entry, binding });
      }
    } else if (ts.isCallExpression(node) && isRequireOrDynamicImport(node)) {
      const entry = node.arguments[0] && executorchEntry(node.arguments[0]);
      if (entry) uses.push({ entry, binding: 'require or import()' });
    } else if (
      (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) &&
      node.text === EXECUTORCH_JSI_GLOBAL
    ) {
      uses.push({ entry: 'native bridge', binding: EXECUTORCH_JSI_GLOBAL });
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true));
  return uses;
};

const ungatedUses = (fileName: string, source: string) =>
  executorchUses(fileName, source)
    .filter(({ binding }) => !NAMES_THAT_BUILD_NO_MODULE.has(binding))
    .map(({ entry, binding }) => `${fileName}: ${binding} from ${entry}`);

type Factory = (...args: unknown[]) => Promise<unknown>;

const factoryNames = Object.keys(gated);

const loadGate = (cpuinfo: string) => {
  jest.resetModules();
  (require('react-native').Platform as { OS: string }).OS = 'android';
  require('@dr.pogodin/react-native-fs').readFile.mockResolvedValue(cpuinfo);
  return {
    gate: require('../utils/gatedExecutorch') as Record<string, Factory>,
    ungated: {
      ...require('react-native-executorch'),
      ...require('react-native-executorch/llm'),
    } as Record<string, jest.Mock>,
    UnsupportedCpuError: require('../utils/cpuSupport')
      .UnsupportedCpuError as new () => Error,
  };
};

describe('the one place that may build an ExecuTorch module', () => {
  it('is the only source file that takes anything from ExecuTorch able to build one', () => {
    const files = sourceFiles('.');
    const offenders = files
      .filter((file) => file !== GATE_FILE)
      .flatMap((file) =>
        ungatedUses(file, fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'))
      );

    expect(files).toEqual(expect.arrayContaining(SCANNED_CALLERS));
    expect(offenders).toEqual([]);
  });

  it.each([
    [
      'a named factory',
      "import { createTextEmbedder } from 'react-native-executorch';",
    ],
    [
      'a renamed factory',
      "import { createLLMRunner as make } from 'react-native-executorch/llm';",
    ],
    [
      'a hook from the main entry',
      "import { useSpeechToText } from 'react-native-executorch';",
    ],
    [
      'a module class from the legacy entry',
      "import { LLMModule } from 'react-native-executorch/legacy';",
    ],
    ['a namespace', "import * as rne from 'react-native-executorch';"],
    ['a default import', "import rne from 'react-native-executorch';"],
    ['a require', "const rne = require('react-native-executorch/speech');"],
    [
      'a dynamic import',
      "const { loadModel } = await import('react-native-executorch');",
    ],
    ['a re-export', "export { loadModel } from 'react-native-executorch';"],
    ['a star re-export', "export * from 'react-native-executorch/cv';"],
    [
      'the native bridge itself',
      'globalThis.__rnexecutorch_jsi__.loadModel(path);',
    ],
  ])('catches a new path that takes %s', (_, source) => {
    expect(ungatedUses('new.ts', source)).toHaveLength(1);
  });

  it.each([
    "import type { TextEmbedder } from 'react-native-executorch';",
    "import { type WhisperSpeechToText, models } from 'react-native-executorch';",
    "import { ResourceFetcher } from 'react-native-executorch/legacy';",
    "import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher/legacy';",
    "export type { ReverbVoice } from 'react-native-executorch';",
  ])('lets through an import that builds nothing: %s', (source) => {
    expect(ungatedUses('new.ts', source)).toEqual([]);
  });

  it('wraps every factory it takes from ExecuTorch under the same name', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, GATE_FILE), 'utf8');
    const taken = executorchUses(GATE_FILE, source).map(
      ({ binding }) => binding
    );

    expect(taken.length).toBeGreaterThan(0);
    expect(Object.keys(gated).sort()).toEqual([...taken].sort());
    const ungated: Record<string, unknown> = {
      ...executorch,
      ...executorchLlm,
    };
    for (const name of taken) {
      expect(gated[name as keyof typeof gated]).not.toBe(ungated[name]);
    }
  });

  it('takes no factory from ExecuTorch until one is called, so loading it at startup reads nothing', async () => {
    jest.resetModules();
    (require('react-native').Platform as { OS: string }).OS = 'android';
    require('@dr.pogodin/react-native-fs').readFile.mockResolvedValue(
      ARMV82_CPUINFO
    );
    const read: string[] = [];
    const recording = (actual: Record<string, unknown>) =>
      new Proxy(actual, {
        get: (target, key) => {
          if (typeof key === 'string' && key.startsWith('create')) {
            read.push(key);
          }
          return target[key as string];
        },
      });
    jest.doMock('react-native-executorch', () =>
      recording({ createTextEmbedder: jest.fn(async () => ({})) })
    );
    jest.doMock('react-native-executorch/llm', () =>
      recording({ createLLMRunner: jest.fn(async () => ({})) })
    );

    const gate = require('../utils/gatedExecutorch') as Record<string, Factory>;
    expect(read).toEqual([]);

    await gate.createTextEmbedder('/model.pte');
    expect(read).toEqual(['createTextEmbedder']);
    jest.dontMock('react-native-executorch');
    jest.dontMock('react-native-executorch/llm');
  });

  it.each(factoryNames)(
    '%s refuses on a CPU without LSE atomics before ExecuTorch sees the call',
    async (name) => {
      const { gate, ungated, UnsupportedCpuError } = loadGate(ARMV80_CPUINFO);

      await expect(gate[name]('/model.pte')).rejects.toBeInstanceOf(
        UnsupportedCpuError
      );
      expect(ungated[name]).not.toHaveBeenCalled();
    }
  );

  it.each(factoryNames)(
    '%s hands its arguments to ExecuTorch on a CPU with LSE atomics',
    async (name) => {
      const { gate, ungated } = loadGate(ARMV82_CPUINFO);
      const built = { name };
      ungated[name].mockResolvedValueOnce(built);

      await expect(gate[name]('/model.pte', { option: 1 })).resolves.toBe(
        built
      );
      expect(ungated[name]).toHaveBeenCalledWith('/model.pte', { option: 1 });
    }
  );
});
