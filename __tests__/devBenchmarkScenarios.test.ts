import {
  BASE_CHAT_SCENARIO,
  DEV_BENCHMARK_SCENARIOS,
  DOCUMENT_SCENARIO,
  SHORT_FACTS_SCENARIO,
  WEB_TOPIC_SWITCH_ANSWERED_SCENARIO,
  WEB_TOPIC_SWITCH_GERMAN_SCENARIO,
  WEB_TOPIC_SWITCH_SCENARIO,
} from '../utils/devBenchmark/scenarios';
import { detectQuestionLanguage } from '../utils/questionLanguage';

describe('base chat scenario', () => {
  it('walks greeting, English, Polish follow-up, Hindi list, table, Urdu', () => {
    expect(BASE_CHAT_SCENARIO.turns.map((turn) => turn.language)).toEqual([
      'pl',
      'en',
      'pl',
      'hi',
      'en',
      'ur',
    ]);
  });

  it.each(BASE_CHAT_SCENARIO.turns.map((turn) => [turn.prompt, turn.language]))(
    'is read by the app as the language it is meant to test: %s',
    (prompt, language) => {
      expect(detectQuestionLanguage(prompt)?.code).toBe(language);
    }
  );

  it('opens with a greeting and asks for seven items and a table', () => {
    const [greeting, , , list, table] = BASE_CHAT_SCENARIO.turns;
    expect(greeting?.greeting).toBe(true);
    expect(list?.expectListItems).toBe(7);
    expect(table?.expectTable).toBe(true);
  });

  it('is part of the benchmark under a unique id', () => {
    const ids = DEV_BENCHMARK_SCENARIOS.map((scenario) => scenario.id);
    expect(ids).toContain(BASE_CHAT_SCENARIO.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('short facts scenario', () => {
  it.each(
    SHORT_FACTS_SCENARIO.turns.map((turn) => [turn.prompt, turn.language])
  )(
    'is read by the app as the language it is meant to test: %s',
    (prompt, language) => {
      expect(detectQuestionLanguage(prompt)?.code).toBe(language);
    }
  );

  it('gives every turn an answer it can check', () => {
    for (const turn of SHORT_FACTS_SCENARIO.turns) {
      expect(!!turn.expectAnyOf?.length || !!turn.expectCountTo).toBe(true);
    }
  });

  it('is part of the benchmark', () => {
    expect(DEV_BENCHMARK_SCENARIOS).toContain(SHORT_FACTS_SCENARIO);
  });
});

describe('document scenario', () => {
  it.each(DOCUMENT_SCENARIO.turns.map((turn) => [turn.prompt, turn.language]))(
    'is read by the app as the language it is meant to test: %s',
    (prompt, language) => {
      expect(detectQuestionLanguage(prompt)?.code).toBe(language);
    }
  );

  it('asks only for facts the document states', () => {
    const text = DOCUMENT_SCENARIO.document!.text;
    for (const turn of DOCUMENT_SCENARIO.turns) {
      expect(turn.expectAnyOf!.some((fact) => text.includes(fact))).toBe(true);
    }
  });

  it('is part of the benchmark', () => {
    expect(DEV_BENCHMARK_SCENARIOS).toContain(DOCUMENT_SCENARIO);
  });
});

describe('web topic switch scenarios', () => {
  const scenarios = [
    WEB_TOPIC_SWITCH_SCENARIO,
    WEB_TOPIC_SWITCH_ANSWERED_SCENARIO,
    WEB_TOPIC_SWITCH_GERMAN_SCENARIO,
  ];

  it('are part of the benchmark with web search on', () => {
    for (const scenario of scenarios) {
      expect(DEV_BENCHMARK_SCENARIOS).toContain(scenario);
      expect(scenario.web).toBe(true);
    }
    expect(WEB_TOPIC_SWITCH_SCENARIO.id).toBe('web-topic-switch');
  });

  it.each(
    scenarios.flatMap((scenario) =>
      scenario.turns.map((turn) => [turn.prompt, turn.language])
    )
  )(
    'is read by the app as the language it is meant to test: %s',
    (prompt, language) => {
      expect(detectQuestionLanguage(prompt)?.code).toBe(language);
    }
  );

  it('switches topic from gold to Paris to an egg', () => {
    const [gold, paris, egg] = WEB_TOPIC_SWITCH_SCENARIO.turns;
    expect(gold?.forbidTopics).toBeUndefined();
    expect(paris?.forbidTopics).toContain('gold');
    expect(paris?.expectTopics).toContain('Paris');
    expect(egg?.forbidTopics).toEqual(
      expect.arrayContaining(['gold', 'Paris'])
    );
  });

  it('forbids no term it also expects', () => {
    for (const scenario of scenarios) {
      for (const turn of scenario.turns) {
        const forbidden = (turn.forbidTopics ?? []).map((term) =>
          term.toLowerCase()
        );
        for (const term of turn.expectTopics ?? []) {
          expect(forbidden).not.toContain(term.toLowerCase());
        }
      }
    }
  });
});
