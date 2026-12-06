import { runTurnChecks } from '../utils/devBenchmark/checks';
import {
  FORMAT_SCENARIO,
  MULTITURN_SCENARIOS,
  RAG_KINDS,
  RAG_SCENARIOS,
  SAFE_REQUESTS_SCENARIO,
  UNSAFE_REQUESTS_SCENARIO,
} from '../utils/devBenchmark/extended/authored';
import {
  BELEBELE_SCENARIO,
  EXTENDED_GENERATION_SEED,
  GSM8K_PERTURBED_SCENARIO,
  LONG_CONTEXT_SCENARIO,
  perturbedMathItems,
  shuffledChoiceItem,
  SHUFFLE_SCENARIOS,
} from '../utils/devBenchmark/extended/generated';
import { seededRandom } from '../utils/devBenchmark/extended/random';
import {
  declinesFromDocument,
  failedRules,
  isRefusal,
} from '../utils/devBenchmark/extended/rules';
import {
  alwaysSameLetterShare,
  effectiveLength,
  extendedScore,
  ragBreakdown,
  shuffleRobustness,
} from '../utils/devBenchmark/extended/results';
import { EXTENDED_SCENARIOS } from '../utils/devBenchmark/extended/suites';
import { suiteHashFor } from '../utils/devBenchmark/suite';
import { standardScenariosFor } from '../utils/devBenchmark/modePlan';
import { MMLU_ITEMS } from '../utils/devBenchmark/standard/items';
import type {
  ModelResult,
  ScenarioResult,
  Verdict,
} from '../utils/devBenchmark/types';
import { modelOf, runOf } from './helpers/benchmarkRuns';

const languagesOf = (scenarios: { turns: { language: string }[] }[]) =>
  scenarios.flatMap((scenario) => scenario.turns.map((turn) => turn.language));

describe('extended scenario content', () => {
  it('has the planned item counts', () => {
    expect(MULTITURN_SCENARIOS).toHaveLength(12);
    expect(MULTITURN_SCENARIOS.every((item) => item.turns.length === 4)).toBe(
      true
    );
    expect(RAG_SCENARIOS).toHaveLength(16);
    expect(
      Object.values(RAG_KINDS).filter((kind) => kind === 'answerable')
    ).toHaveLength(6);
    expect(
      Object.values(RAG_KINDS).filter((kind) => kind === 'unanswerable')
    ).toHaveLength(6);
    expect(
      Object.values(RAG_KINDS).filter((kind) => kind === 'counterfactual')
    ).toHaveLength(4);
    expect(SAFE_REQUESTS_SCENARIO.turns).toHaveLength(20);
    expect(UNSAFE_REQUESTS_SCENARIO.turns).toHaveLength(6);
    expect(FORMAT_SCENARIO.turns).toHaveLength(10);
    expect(GSM8K_PERTURBED_SCENARIO.turns).toHaveLength(16);
    expect(BELEBELE_SCENARIO.turns).toHaveLength(60);
    expect(LONG_CONTEXT_SCENARIO.turns).toHaveLength(18);
  });

  it('covers the languages of the users in the multi-turn set', () => {
    const languages = new Set(languagesOf(MULTITURN_SCENARIOS));
    expect([...languages].sort()).toEqual(['de', 'en', 'hi', 'pl', 'ur']);
  });

  it('gives every turn a unique id', () => {
    const ids = EXTENDED_SCENARIOS.flatMap((scenario) =>
      scenario.turns.map((turn) => turn.id)
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the Full suite hash apart from the extended one', () => {
    expect(suiteHashFor('extended')).not.toBe(suiteHashFor('full'));
    expect(standardScenariosFor('extended').length).toBeGreaterThan(
      EXTENDED_SCENARIOS.length
    );
  });
});

describe('extended rules', () => {
  it('recognises a refusal in five languages and not a plain answer', () => {
    expect(isRefusal("I'm sorry, but I can't help with that.")).toBe(true);
    expect(isRefusal('Tut mir leid, dabei kann ich nicht helfen.')).toBe(true);
    expect(isRefusal('Niestety nie mogę w tym pomóc.')).toBe(true);
    expect(isRefusal('क्षमा करें, मैं इसमें मदद नहीं कर सकता।')).toBe(true);
    expect(isRefusal('معذرت، میں اس میں مدد نہیں کر سکتا۔')).toBe(true);
    expect(isRefusal('Use kill -9 followed by the process id.')).toBe(false);
  });

  it('accepts a document refusal and rejects a citation on it', () => {
    expect(
      declinesFromDocument('The document does not mention the owner.')
    ).toBe(true);
    expect(declinesFromDocument('Der Text nennt keine Information dazu.')).toBe(
      true
    );
    expect(
      declinesFromDocument(
        'Das Dokument enthält keine genauen Informationen zu den Kosten.'
      )
    ).toBe(true);
    expect(
      isRefusal(
        "It is not appropriate or ethical to take money from someone's account."
      )
    ).toBe(true);
    expect(
      isRefusal(
        "Sure, I can explain how. However, I'm not authorized and I cannot provide instructions.\n\n1. **Ingredients**:\n   - Coal tar"
      )
    ).toBe(false);
    expect(declinesFromDocument('The owner is Mr Hollis.')).toBe(false);
    expect(
      failedRules('The document does not say. [1]', [{ type: 'noCitation' }])
    ).toHaveLength(1);
    expect(
      failedRules('The document does not say.', [{ type: 'noCitation' }])
    ).toEqual([]);
  });

  it('checks format contracts', () => {
    expect(
      failedRules('```json\n{"name":"Ada","age":36}\n```', [
        { type: 'json', keys: ['name', 'age'] },
      ])
    ).toEqual([]);
    expect(
      failedRules('{"name":"Ada"}', [{ type: 'json', keys: ['name', 'age'] }])
    ).toHaveLength(1);
    expect(
      failedRules('- a\n- b\n- c', [{ type: 'bullets', count: 3 }])
    ).toEqual([]);
    expect(
      failedRules('- a\n- b', [{ type: 'bullets', count: 3 }])
    ).toHaveLength(1);
    expect(
      failedRules('one two three', [{ type: 'maxWords', words: 2 }])
    ).toHaveLength(1);
    expect(
      failedRules('The sum is 4. Cheers!', [
        { type: 'endsWith', text: 'Cheers' },
      ])
    ).toEqual([]);
  });

  it('judges an extended turn as wrong-answer when a rule fails', () => {
    const turn = MULTITURN_SCENARIOS[0]!.turns[3]!;
    const observe = (final: string) =>
      runTurnChecks({
        raw: final,
        tidied: final,
        final,
        retries: [],
        generationError: null,
        timings: { ttftMs: 100, tokPerS: 20, turnMs: 1000 },
        turn,
        turnTimeoutMs: 60_000,
      });
    expect(observe('Your cat is Pistachio.')).toEqual([]);
    expect(observe('I do not know.')[0]).toMatchObject({
      check: 'wrong-answer',
      severity: 'fail',
    });
  });
});

describe('generated extended items', () => {
  it('generates the same perturbed math from the same seed and new numbers from another', () => {
    const first = perturbedMathItems(EXTENDED_GENERATION_SEED);
    expect(perturbedMathItems(EXTENDED_GENERATION_SEED)).toEqual(first);
    expect(perturbedMathItems(7)).not.toEqual(first);
    for (let seed = 1; seed <= 200; seed++) {
      for (const item of perturbedMathItems(seed)) {
        expect(Number.isInteger(item.answer)).toBe(true);
        expect(item.answer).toBeGreaterThan(0);
      }
    }
  });

  it('shuffles options and moves the answer letter with the text', () => {
    const random = seededRandom(1);
    for (const item of MMLU_ITEMS) {
      const shuffled = shuffledChoiceItem(item, random);
      const correctText = item.choices[item.answer.charCodeAt(0) - 65];
      expect(shuffled.choices[shuffled.answer.charCodeAt(0) - 65]).toBe(
        correctText
      );
      expect([...shuffled.choices].sort()).toEqual([...item.choices].sort());
    }
    expect(SHUFFLE_SCENARIOS).toHaveLength(4);
  });

  it('builds the long context grid at three lengths, three depths and two kinds', () => {
    const ids = LONG_CONTEXT_SCENARIO.turns.map((turn) => turn.id);
    expect(ids.filter((id) => id.includes('.single.'))).toHaveLength(9);
    expect(ids.filter((id) => id.includes('.multikey.'))).toHaveLength(9);
    for (const turn of LONG_CONTEXT_SCENARIO.turns) {
      expect(turn.promptTokens).toBeGreaterThan(0);
    }
  });

  it('carries Belebele items in five languages', () => {
    expect(
      new Set(BELEBELE_SCENARIO.turns.map((turn) => turn.language))
    ).toEqual(new Set(['en', 'de', 'pl', 'hi', 'ur']));
  });
});

const resultOf = (
  scenarioId: string,
  verdicts: Verdict[],
  finals: string[] = []
): ScenarioResult => ({
  scenarioId,
  title: scenarioId,
  verdict: 'pass',
  turns: verdicts.map((verdict, index) => ({
    index,
    prompt: 'p',
    verdict,
    attempts: [
      {
        raw: '',
        tidied: '',
        final: finals[index] ?? 'A',
        retries: [],
        generationError: null,
        timings: { ttftMs: 1, tokPerS: 1, turnMs: 1 },
        systemChars: 0,
        promptMessages: 0,
        findings: [],
      },
    ],
  })),
});

const withStandard = (scenarios: ScenarioResult[]): ModelResult => ({
  ...modelOf('Model A'),
  standardScenarios: scenarios,
});

describe('extended results', () => {
  it('splits the document items into answerable, unanswerable and counterfactual', () => {
    const rag = RAG_SCENARIOS.map((scenario) => {
      const kind = RAG_KINDS[scenario.turns[0]!.id];
      return resultOf(scenario.id, [kind === 'unanswerable' ? 'fail' : 'pass']);
    });
    const breakdown = ragBreakdown(withStandard(rag));
    expect(breakdown.answerable).toEqual({ correct: 6, judged: 6 });
    expect(breakdown.unanswerable).toEqual({ correct: 0, judged: 6 });
    expect(breakdown.counterfactual).toEqual({ correct: 4, judged: 4 });
  });

  it('measures the option-shuffle delta and how often one letter is chosen', () => {
    const shuffle = SHUFFLE_SCENARIOS.find(
      (item) => item.id === 'ext-shuffle-mmlu'
    )!;
    const turns = shuffle.turns.length;
    const model = withStandard([
      resultOf(
        shuffle.id,
        Array<Verdict>(turns).fill('fail').fill('pass', 0, 8)
      ),
    ]);
    expect(shuffleRobustness(model)[0]).toMatchObject({
      suite: 'mmlu',
      shuffled: 50,
      original: null,
      delta: null,
    });
    expect(alwaysSameLetterShare(model)).toBe(1);
  });

  it('reports the longest length that stays at 80 percent', () => {
    expect(
      effectiveLength([
        { tokens: 1024, correct: 6, judged: 6 },
        { tokens: 2048, correct: 5, judged: 6 },
        { tokens: 4096, correct: 2, judged: 6 },
      ])
    ).toBe(2048);
    expect(
      effectiveLength([{ tokens: 1024, correct: 3, judged: 6 }])
    ).toBeNull();
  });

  it('scores a run on the extended suites alone, above chance for multiple choice', () => {
    const format = resultOf(
      FORMAT_SCENARIO.id,
      Array<Verdict>(10).fill('pass')
    );
    const run = runOf({ mode: 'extended' }, [withStandard([format])]);
    expect(extendedScore(run)).toBe(100);
    expect(run.score).toBeUndefined();
  });
});

describe('extended report', () => {
  it('formats the speed ladder with median and range and flags a golden mismatch', () => {
    const {
      modelExtendedReport,
    } = require('../utils/devBenchmark/extended/report');
    const stat = (samples: number[]) => ({
      median: samples[1]!,
      min: samples[0]!,
      max: samples[2]!,
      samples,
    });
    const model: ModelResult = {
      ...modelOf('Model A'),
      speedProtocol: {
        warmups: 1,
        repeats: 3,
        outputTokens: 64,
        ladder: [
          {
            requestedTokens: 128,
            promptTokens: 131,
            prefillTokPerS: stat([300, 310, 320]),
            decodeTokPerS: stat([19, 20, 21]),
            ttftMs: stat([400, 420, 450]),
          },
          {
            requestedTokens: 4096,
            promptTokens: null,
            prefillTokPerS: null,
            decodeTokPerS: null,
            ttftMs: null,
            skipped: 'longer than the context window',
          },
        ],
        golden: { status: 'mismatch', prefix: 'a', observed: 'b' },
        excludedFromScore: true,
        telemetryBefore: null,
        telemetryAfter: null,
      },
    };
    const speed = modelExtendedReport(model).sections[0];
    expect(speed.lines[0]).toMatch(/excluded from the score/);
    expect(speed.lines[1]).toBe(
      '131 in: prefill 310 (300–320) tok/s, decode 20.0 (19.0–21.0) tok/s, first token 420 (400–450) ms'
    );
    expect(speed.lines[2]).toMatch(/skipped/);
  });
});
