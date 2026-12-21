import { z } from 'zod';
import legacyCatalog from '../catalog/model-catalog.json';
import catalog from '../catalog/model-catalog-v2.json';
import rne011Catalog from '../catalog/model-catalog-v3.json';
import rne1Catalog from '../catalog/model-catalog-v4.json';
import { runnerCanLoad } from '../constants/model-exports';
import { DEFAULT_MODELS } from '../constants/default-models';
import { RETIRED_MODEL_NAMES } from '../constants/retired-models';
import {
  modelCatalogEntrySchema,
  modelCatalogManifestSchema,
} from '../utils/modelCatalogSchema';

const legacyManifestSchema = z.object({
  schemaVersion: z.literal(1),
  models: z.array(modelCatalogEntrySchema.omit({ minAppVersion: true })).min(1),
});

const names = (manifest: { models: { modelName: string }[] }) =>
  manifest.models.map((m) => m.modelName);

describe('catalog/model-catalog-v2.json', () => {
  it('matches the manifest schema', () => {
    expect(modelCatalogManifestSchema.safeParse(catalog).success).toBe(true);
  });

  it('has no duplicate model names', () => {
    expect(new Set(names(catalog)).size).toBe(names(catalog).length);
  });

  it('carries every model of the legacy catalog', () => {
    expect(names(catalog)).toEqual(
      expect.arrayContaining(names(legacyCatalog))
    );
  });

  it('gates every model the legacy catalog does not list behind a minimum app version', () => {
    const legacyNames = new Set(names(legacyCatalog));
    const onlyHere = catalog.models.filter(
      (m) => !legacyNames.has(m.modelName)
    );

    for (const model of onlyHere) {
      expect(model).toHaveProperty('minAppVersion');
    }
  });
});

describe('catalog/model-catalog.json (apps up to 1.3.4)', () => {
  it('stays on schema version 1 and lists no gated model', () => {
    expect(legacyManifestSchema.safeParse(legacyCatalog).success).toBe(true);
  });

  it('has no duplicate model names', () => {
    expect(new Set(names(legacyCatalog)).size).toBe(
      names(legacyCatalog).length
    );
  });
});

const pathsOf = (model: (typeof rne011Catalog.models)[number]) =>
  [model.modelPath, model.tokenizerPath, model.tokenizerConfigPath].flatMap(
    (path) => (typeof path === 'string' ? [path] : Object.values(path))
  );

describe('catalog/model-catalog-v3.json (apps on the RNE 0.11 runner)', () => {
  it('matches the manifest schema', () => {
    expect(modelCatalogManifestSchema.safeParse(rne011Catalog).success).toBe(
      true
    );
  });

  it('lists every model of the /legacy catalog except the retired ones', () => {
    expect(names(rne011Catalog)).toEqual(
      names(catalog).filter((name) => !RETIRED_MODEL_NAMES.includes(name))
    );
  });

  it('points every model at an export newer than v0.9', () => {
    const preSchemaExport = /\/resolve\/v0\.(8|9)\.0\//;
    const stuckOnOldExport = rne011Catalog.models
      .filter((model) => pathsOf(model).some((p) => preSchemaExport.test(p)))
      .map((model) => model.modelName);

    expect(stuckOnOldExport).toEqual([]);
  });
});

describe('catalog/model-catalog-v4.json (apps on RNE 1.0)', () => {
  it('matches the manifest schema', () => {
    expect(modelCatalogManifestSchema.safeParse(rne1Catalog).success).toBe(
      true
    );
  });

  it('lists the same models as the RNE 0.11 catalog', () => {
    expect(names(rne1Catalog)).toEqual(names(rne011Catalog));
  });

  it('points only at exports the RNE 1.0 runner can load', () => {
    const unloadable = rne1Catalog.models
      .flatMap(pathsOf)
      .filter((path) => !runnerCanLoad(path));
    expect(unloadable).toEqual([]);
  });

  it('points every model at the export RNE 1.0 itself ships, and Gemma 4 VL on Vulkan at the re-export that stops it writing garbage on Xclipse', () => {
    const repoRne1KeepsOnV0111 = (path: string) =>
      /\/(LFM3-ExecuTorch|gemma-4-E2B-it-ExecuTorch)\/resolve\//.test(path);
    const isGemmaVlVulkan = (path: string) =>
      /\/gemma-4-E2B-it-ExecuTorch\/resolve\/[^/]+\/e2b\/vulkan\//.test(path);
    const expectedTag = (path: string) => {
      if (isGemmaVlVulkan(path)) return '/resolve/v1.1.0-dev/';
      if (repoRne1KeepsOnV0111(path)) return '/resolve/v0.11.1/';
      return '/resolve/v1.0.0/';
    };
    const offTheRne1Tag = rne1Catalog.models
      .flatMap(pathsOf)
      .filter((path) => path.endsWith('.pte'))
      .filter((path) => !path.includes(expectedTag(path)));
    expect(offTheRne1Tag).toEqual([]);
  });

  it('asks to update the LFM 3 exports 1.4.x downloaded, which RNE 1.0 replaced with v0.11.1', () => {
    expect(
      runnerCanLoad(
        'https://huggingface.co/software-mansion/LFM3-ExecuTorch/resolve/v1.0.0/1_7b/xnnpack/lfm_3_1_7b_xnnpack_8da4w.pte'
      )
    ).toBe(false);
  });

  it('asks to update the Gemma 4 VL export 1.4.x downloaded on Android, which the RNE 1.0 Vulkan backend aborts on', () => {
    expect(
      runnerCanLoad(
        'https://huggingface.co/software-mansion/gemma-4-E2B-it-ExecuTorch/resolve/v1.0.0/e2b/vulkan/gemma_4_e2b_vulkan_8da4w.pte'
      )
    ).toBe(false);
  });

  it('asks for an update of every model downloaded from an older export', () => {
    const olderExports = rne011Catalog.models
      .flatMap(pathsOf)
      .filter((path) => !path.includes('/resolve/v1.0.0/'));
    expect(olderExports.length).toBeGreaterThan(0);
    expect(olderExports.filter(runnerCanLoad)).toEqual([]);
  });

  it('downloads the same files as the catalog built into the app', () => {
    const iosPath = (path: string | { ios: string }) =>
      typeof path === 'string' ? path : path.ios;
    const builtIn = new Map(DEFAULT_MODELS.map((m) => [m.modelName, m]));
    for (const model of rne1Catalog.models) {
      expect(builtIn.get(model.modelName)).toMatchObject({
        modelPath: iosPath(model.modelPath),
        tokenizerPath: iosPath(model.tokenizerPath),
        tokenizerConfigPath: iosPath(model.tokenizerConfigPath),
      });
    }
  });
});
