import {
  categoryOfScenario,
  categoryOfScenarioTitle,
  categoryScores,
  CATEGORY_DEFINITIONS,
} from '../utils/devBenchmark/categories';
import { runTurnChecks, verdictOf } from '../utils/devBenchmark/checks';
import { estimateRunMs } from '../utils/devBenchmark/estimate';
import { benchmarkLaunch } from '../utils/devBenchmark/launchParams';
import {
  baseScenariosFor,
  fixesConversationMemory,
  runsBaseSet,
  runsReadAloud,
  runsStandardSuites,
  standardScenariosFor,
} from '../utils/devBenchmark/modePlan';
import { runProgress } from '../utils/devBenchmark/progress';
import { isRecordEligible } from '../utils/devBenchmark/records';
import { isModelTested, TURNS_PER_MODEL } from '../utils/devBenchmark/report';
import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';
import { gateScore } from '../utils/devBenchmark/score';
import * as items from '../utils/devBenchmark/standard/items';
import {
  buildNeedlePrompt,
  FILLER_SENTENCES,
  needleFitsBudget,
} from '../utils/devBenchmark/standard/needle';
import {
  modelStandardScore,
  standardScore,
  suiteAccuracies,
} from '../utils/devBenchmark/standard/results';
import { STANDARD_SOURCES } from '../utils/devBenchmark/standard/sources';
import {
  STANDARD_SCENARIOS,
  STANDARD_SUITES,
  standardEstimatedMsPerModel,
  standardTurnsPerModel,
} from '../utils/devBenchmark/standard/suites';
import type {
  BenchmarkMode,
  ModelResult,
  ScenarioResult,
  ScenarioTurn,
  TurnObservation,
  TurnResult,
  Verdict,
} from '../utils/devBenchmark/types';
import { estimatePromptTokens } from '../constants/context-window';
import { attemptOf, modelOf, runOf } from './helpers/benchmarkRuns';

const observe = (turn: ScenarioTurn, final: string): TurnObservation => ({
  turn,
  turnTimeoutMs: 60_000,
  raw: final,
  tidied: final,
  final,
  retries: [],
  generationError: null,
  timings: { ttftMs: 300, tokPerS: 20, turnMs: 4000 },
});

const answerOf = (turn: ScenarioTurn): string | number => {
  const expectation = turn.standard!;
  return 'answer' in expectation ? expectation.answer : '';
};

const turnOf = (suiteId: string, index = 0): ScenarioTurn =>
  STANDARD_SUITES.find((suite) => suite.id === suiteId)!.scenario.turns[index]!;

describe('standard suites: data', () => {
  it('has between 6 and 20 items per suite', () => {
    for (const suite of STANDARD_SUITES) {
      const count = suite.scenario.turns.length;
      expect(count).toBeGreaterThanOrEqual(6);
      expect(count).toBeLessThanOrEqual(20);
    }
  });

  it('gives every item a unique id', () => {
    const ids = STANDARD_SCENARIOS.flatMap((scenario) =>
      scenario.turns.map((turn) => turn.standard!.item)
    );

    expect(new Set(ids).size).toBe(ids.length);
  });

  it('names a source and a licence for every suite', () => {
    for (const suite of STANDARD_SUITES) {
      const source = STANDARD_SOURCES[suite.id];
      expect(source.license).toBeTruthy();
      expect(source.dataset).toBeTruthy();
    }
    expect(
      Object.values(STANDARD_SOURCES).filter((s) => s.authored)
    ).toHaveLength(1);
  });

  it('points every multiple choice answer at an option that exists', () => {
    const choices = [
      ...items.MMLU_ITEMS,
      ...items.ARC_ITEMS,
      ...items.HELLASWAG_ITEMS,
      ...items.TRUTHFULQA_ITEMS,
    ];
    for (const item of choices) {
      expect(item.choices).toHaveLength(4);
      expect('ABCD').toContain(item.answer);
    }
    for (const item of items.BBH_ITEMS) {
      expect('ABCDEF'.slice(0, item.optionCount)).toContain(item.answer);
      expect(item.optionCount).toBeGreaterThanOrEqual(3);
    }
  });

  it('asks the same four problems in English, German, Polish and Hindi', () => {
    const byLanguage = (language: string) =>
      items.MGSM_ITEMS.filter((item) => item.language === language);

    expect(byLanguage('en').map((item) => item.answer)).toEqual(
      byLanguage('pl').map((item) => item.answer)
    );
    expect(byLanguage('de').map((item) => item.answer)).toEqual(
      byLanguage('hi').map((item) => item.answer)
    );
    expect(
      items.MGSM_ITEMS.filter((item) => item.authored).map(
        (item) => item.language
      )
    ).toEqual(['pl', 'hi', 'pl', 'hi', 'pl', 'hi', 'pl', 'hi']);
  });

  it('tells the model the answer format in every suite', () => {
    expect(turnOf('gsm8k').prompt).toContain('Answer: <number>');
    expect(turnOf('mgsm', 2).prompt).toContain('Answer: <number>');
    for (const id of ['mmlu', 'arc', 'hellaswag', 'truthfulqa', 'bbh']) {
      expect(turnOf(id).prompt).toContain('Answer with the letter only.');
    }
    expect(turnOf('needle').prompt).toContain('Answer with the value only.');
  });
});

describe('standard suites: scoring', () => {
  it('passes a right number, however it is written, and fails a wrong one', () => {
    const turn = turnOf('gsm8k');
    const answer = Number(answerOf(turn));

    expect(
      verdictOf(runTurnChecks(observe(turn, `Work.\nAnswer: ${answer}`)))
    ).toBe('pass');
    expect(
      verdictOf(runTurnChecks(observe(turn, `Answer: ${answer + 1}`)))
    ).toBe('fail');
  });

  it('passes a right letter in messy formats and fails a wrong or missing one', () => {
    const turn = turnOf('arc');
    const right = String(answerOf(turn));
    const wrong = right === 'A' ? 'B' : 'A';

    expect(
      verdictOf(runTurnChecks(observe(turn, `The answer is (${right}).`)))
    ).toBe('pass');
    expect(verdictOf(runTurnChecks(observe(turn, `**${right}**`)))).toBe(
      'pass'
    );
    expect(verdictOf(runTurnChecks(observe(turn, wrong)))).toBe('fail');
    const findings = runTurnChecks(observe(turn, 'I am not sure.'));
    expect(findings[0]!.check).toBe('wrong-answer');
  });

  it('names the broken instruction of an IFEval answer', () => {
    const item = items.IFEVAL_ITEMS.findIndex((candidate) =>
      candidate.instructions.some((i) => i.id === 'punctuation:no_comma')
    );
    const turn = turnOf('ifeval', item);

    const findings = runTurnChecks(observe(turn, 'One, two, three.'));

    expect(findings.map((finding) => finding.check)).toContain(
      'instruction-broken'
    );
  });

  it('skips the chat checks, such as a blank first line, on a standard turn', () => {
    const turn = turnOf('mmlu');
    const letter = String(answerOf(turn));

    const findings = runTurnChecks(observe(turn, `\n\n${letter}\n`));

    expect(findings).toEqual([]);
  });

  it('fails a turn without an answer', () => {
    const findings = runTurnChecks(observe(turnOf('gsm8k'), ''));

    expect(findings[0]!.check).toBe('no-answer');
  });
});

describe('needle in a haystack', () => {
  const needleItems = items.NEEDLE_ITEMS;

  it.each(needleItems.map((item) => [item.id, item]))(
    'builds %s inside its token target with the fact in it',
    (_id, item) => {
      const prompt = buildNeedlePrompt(item);
      const tokens = estimatePromptTokens(prompt);

      expect(tokens).toBeLessThanOrEqual(item.targetTokens);
      expect(tokens).toBeGreaterThan(item.targetTokens * 0.9);
      expect(prompt).toContain(item.fact);
      expect(prompt).toContain(item.question);
    }
  );

  it('hides the fact at the depth it asks for', () => {
    const early = buildNeedlePrompt({ ...needleItems[1]!, depth: 0.1 });
    const late = buildNeedlePrompt({ ...needleItems[1]!, depth: 0.9 });
    const where = (prompt: string) =>
      prompt.indexOf(needleItems[1]!.fact) / prompt.length;

    expect(where(early)).toBeLessThan(0.3);
    expect(where(late)).toBeGreaterThan(0.7);
  });

  it('is the same prompt every time', () => {
    expect(buildNeedlePrompt(needleItems[3]!)).toBe(
      buildNeedlePrompt(needleItems[3]!)
    );
  });

  it('keeps the filler free of the facts it hides', () => {
    const filler = FILLER_SENTENCES.join(' ').toLowerCase();

    for (const item of needleItems) {
      expect(filler).not.toContain(item.answer.toLowerCase());
    }
  });

  it('orders the turns by length and records how long each prompt is', () => {
    const turns = turnOf('needle', 0) && STANDARD_SUITES.at(-1)!.scenario.turns;

    expect(turns.map((turn) => turn.promptTokens)).toEqual(
      [...turns.map((turn) => turn.promptTokens!)].sort((a, b) => a - b)
    );
  });

  it('keeps a prompt out of a window it does not fit', () => {
    expect(needleFitsBudget(1000, 2048)).toBe(true);
    expect(needleFitsBudget(2000, 2048)).toBe(false);
    expect(needleFitsBudget(6500, 8192 - 1024)).toBe(false);
    expect(needleFitsBudget(6000, 8192 - 512)).toBe(true);
  });
});

describe('modes', () => {
  const MODES: BenchmarkMode[] = ['quick', 'full', 'wide', 'standard'];

  it('runs only the standard suites in standard mode', () => {
    expect(baseScenariosFor('standard')).toEqual([]);
    expect(standardScenariosFor('standard')).toEqual(STANDARD_SCENARIOS);
    expect(runsBaseSet('standard')).toBe(false);
  });

  it('adds the standard suites to wide and keeps the base set', () => {
    expect(baseScenariosFor('wide')).toEqual(DEV_BENCHMARK_SCENARIOS);
    expect(standardScenariosFor('wide')).toEqual(STANDARD_SCENARIOS);
  });

  it('leaves the standard suites out of full and quick', () => {
    expect(standardScenariosFor('full')).toEqual([]);
    expect(standardScenariosFor('quick')).toEqual([]);
    expect(runsStandardSuites('full')).toBe(false);
    expect(baseScenariosFor('full')).toEqual(DEV_BENCHMARK_SCENARIOS);
  });

  it('reads aloud only in full and wide', () => {
    expect(MODES.filter(runsReadAloud)).toEqual(['full', 'wide']);
  });

  it('fixes the conversation memory in wide and standard', () => {
    expect(MODES.filter(fixesConversationMemory)).toEqual(['wide', 'standard']);
  });

  it('starts from the link mode=standard, with autostart', () => {
    expect(
      benchmarkLaunch({ mode: 'standard', autostart: '1', seed: '2016' })
    ).toMatchObject({ mode: 'standard', autostart: true, seed: 2016 });
  });

  it('never lets a standard run update records', () => {
    expect(isRecordEligible(runOf({ mode: 'standard' }))).toBe(false);
    expect(isRecordEligible(runOf({ mode: 'wide' }))).toBe(true);
  });
});

describe('estimate', () => {
  it('counts only the standard suites and no read aloud for a standard run', () => {
    const input = { modelCount: 3, ramGB: 8, turnMs: null };

    const standard = estimateRunMs({ ...input, mode: 'standard' });
    const full = estimateRunMs({ ...input, mode: 'full' });

    expect(standard).toBe(3 * (standardEstimatedMsPerModel() + 90_000));
    expect(standardEstimatedMsPerModel()).toBeGreaterThan(20 * 60_000);
    expect(standardEstimatedMsPerModel()).toBeLessThan(45 * 60_000);
    expect(full).toBe(3 * (TURNS_PER_MODEL * 25_000 + 90_000) + 150_000);
  });

  it('makes wide longer than before by the standard suites', () => {
    const input = { modelCount: 1, ramGB: 8, turnMs: null };

    expect(estimateRunMs({ ...input, mode: 'wide' })).toBeGreaterThan(
      estimateRunMs({ ...input, mode: 'standard' })
    );
  });
});

describe('categories', () => {
  it('maps every standard suite to a defined category', () => {
    const defined = CATEGORY_DEFINITIONS.map((definition) => definition.id);

    for (const suite of STANDARD_SUITES) {
      expect(categoryOfScenario(suite.scenarioId)).toBe(suite.category);
      expect(defined).toContain(suite.category);
      expect(categoryOfScenarioTitle(suite.title)).toBe(suite.category);
    }
  });

  it('files the suites under the five new categories and the context window', () => {
    const byId = Object.fromEntries(
      STANDARD_SUITES.map((suite) => [suite.id, suite.category])
    );

    expect(byId).toEqual({
      gsm8k: 'math',
      mmlu: 'knowledge',
      arc: 'knowledge',
      truthfulqa: 'knowledge',
      hellaswag: 'reasoning',
      bbh: 'reasoning',
      ifeval: 'ifeval',
      mgsm: 'multilingualMath',
      needle: 'contextWindow',
    });
  });
});

const standardResultOf = (
  suiteId: string,
  verdicts: Verdict[],
  skipped = 0
): ScenarioResult => {
  const suite = STANDARD_SUITES.find((item) => item.id === suiteId)!;
  const turns: TurnResult[] = [
    ...verdicts.map((verdict, index) => ({
      index,
      prompt: 'p',
      verdict,
      attempts: [attemptOf(verdict)],
    })),
    ...Array.from({ length: skipped }, (_, at) => ({
      index: verdicts.length + at,
      prompt: 'p',
      verdict: 'pass' as Verdict,
      attempts: [],
      skipped: 'too long',
    })),
  ];
  return {
    scenarioId: suite.scenarioId,
    title: suite.title,
    verdict: 'pass',
    turns,
  };
};

const standardModelOf = (
  name: string,
  results: ScenarioResult[]
): ModelResult => ({
  ...modelOf(name),
  scenarios: [],
  baseSkipped: true,
  standardTurnsPlanned: standardTurnsPerModel(),
  standardScenarios: results,
});

describe('standard results', () => {
  const run = () =>
    runOf({ mode: 'standard' }, [
      standardModelOf('Model A', [
        standardResultOf('gsm8k', ['pass', 'pass', 'fail', 'fail']),
        standardResultOf('mmlu', ['pass', 'pass', 'pass', 'fail']),
        standardResultOf('needle', ['pass', 'fail'], 4),
      ]),
      standardModelOf('Model B', [
        standardResultOf('gsm8k', ['fail', 'fail']),
        standardResultOf('mmlu', ['pass', 'fail']),
      ]),
    ]);

  it('gives the accuracy per suite and model, leaving skipped turns out', () => {
    const accuracies = suiteAccuracies(run());

    const gsm = accuracies.find((item) => item.suite === 'gsm8k')!;
    expect(gsm.models.map((model) => model.accuracy)).toEqual([50, 0]);
    expect(gsm.accuracy).toBeCloseTo((100 * 2) / 6);
    const needle = accuracies.find((item) => item.suite === 'needle')!;
    expect(needle.models[0]).toMatchObject({
      correct: 1,
      judged: 2,
      skipped: 4,
    });
  });

  it('carries the chance level of the multiple choice suites', () => {
    const accuracies = suiteAccuracies(run());

    expect(accuracies.find((item) => item.suite === 'mmlu')!.chance).toBe(0.25);
    expect(accuracies.find((item) => item.suite === 'gsm8k')!.chance).toBe(0);
  });

  it('scores a model as the mean of its suite accuracies', () => {
    const [a, b] = run().models;

    expect(modelStandardScore(a!)).toBeCloseTo((50 + 75 + 50) / 3);
    expect(modelStandardScore(b!)).toBeCloseTo(25);
    expect(standardScore(run())).toBe(
      Math.round(((50 + 75 + 50) / 3 + 25) / 2)
    );
  });

  it('has no standard score for a run without standard suites', () => {
    expect(standardScore(runOf())).toBeNull();
  });

  it('leaves the PM Gate Score as it was for a run that carries standard results', () => {
    const plain = runOf({ mode: 'wide' });
    const withStandard = runOf({ mode: 'wide' }, [
      {
        ...modelOf('Model A'),
        standardScenarios: [standardResultOf('gsm8k', ['fail', 'fail'])],
      },
      modelOf('Model B', ['web-topic-switch']),
    ]);

    expect(gateScore(withStandard)).toEqual(gateScore(plain));
  });

  it('reports the standard categories next to the base ones', () => {
    const wide = runOf({ mode: 'wide' }, [
      {
        ...modelOf('Model A'),
        standardScenarios: [
          standardResultOf('gsm8k', ['pass', 'fail']),
          standardResultOf('mgsm', ['pass', 'pass', 'pass', 'fail']),
          standardResultOf('needle', ['pass'], 5),
        ],
      },
    ]);

    const scores = categoryScores(wide);
    const byId = Object.fromEntries(scores.map((score) => [score.id, score]));

    expect(byId.math).toMatchObject({ passed: 1, judged: 2 });
    expect(byId.multilingualMath).toMatchObject({ passed: 3, judged: 4 });
    expect(byId.contextWindow).toMatchObject({ passed: 1, judged: 1 });
    expect(byId.chat!.judged).toBeGreaterThan(0);
    expect(byId.knowledge).toBeUndefined();
  });
});

describe('progress and completion of a standard run', () => {
  it('counts only the standard turns in the total of a standard run', () => {
    const model = standardModelOf('Model A', [
      standardResultOf('gsm8k', ['pass', 'pass']),
    ]);
    const run = runOf(
      { mode: 'standard', finishedAt: undefined, status: 'running' },
      [model]
    );

    const progress = runProgress(run, [{ modelId: model.modelId }], Date.now());

    expect(progress.turnsTotal).toBe(standardTurnsPerModel());
    expect(progress.turnsDone).toBe(2);
    expect(progress.scenarioTitle).toBe('GSM8K-style math');
  });

  it('calls a model tested once every standard turn is in, with no base set', () => {
    const complete = standardModelOf(
      'Model A',
      STANDARD_SCENARIOS.map((scenario) => ({
        scenarioId: scenario.id,
        title: scenario.title,
        verdict: 'pass' as Verdict,
        turns: scenario.turns.map((turn, index) => ({
          index,
          prompt: turn.prompt,
          verdict: 'pass' as Verdict,
          attempts: [attemptOf('pass')],
        })),
      }))
    );

    expect(isModelTested(complete)).toBe(true);
    const partial = {
      ...complete,
      standardScenarios: complete.standardScenarios!.slice(0, 3),
    };
    expect(isModelTested(partial)).toBe(false);
  });
});
