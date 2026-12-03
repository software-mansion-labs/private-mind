import { estimatePromptTokens } from '../../../constants/context-window';
import {
  ARC_ITEMS,
  HELLASWAG_ITEMS,
  MMLU_ITEMS,
  TRUTHFULQA_ITEMS,
} from '../standard/items';
import { buildNeedlePrompt } from '../standard/needle';
import { CHOICE_LEADS, choiceTurn, mathTurn } from '../standard/suites';
import type { ChoiceItem, MathItem, NeedleItem } from '../standard/types';
import type { Scenario, ScenarioTurn } from '../types';
import { EXTENDED_SCENARIO_VERSION } from './authored';
import { integerBetween, seededRandom, shuffled, type Random } from './random';
import { BELEBELE_ITEMS } from './belebeleItems';

export const EXTENDED_GENERATION_SEED = 1016;

const WRITTEN_TIMEOUT_MS = 120_000;
const SHORT_TIMEOUT_MS = 60_000;
const LONG_CONTEXT_TIMEOUT_MS = 300_000;

type Template = (n: (low: number, high: number) => number) => {
  question: string;
  answer: number;
};

const TEMPLATES: Template[] = [
  (n) => {
    const boxes = n(3, 9);
    const each = n(6, 15);
    const sold = n(2, boxes * each - 1);
    return {
      question: `A farmer packs ${boxes} boxes with ${each} apples in each box. At the market he sells ${sold} apples. How many apples does he have left?`,
      answer: boxes * each - sold,
    };
  },
  (n) => {
    const weekly = n(5, 14);
    const weeks = n(4, 12);
    const gift = n(10, 40);
    const price = n(5, weekly * weeks + gift - 1);
    return {
      question: `Mia saves $${weekly} every week for ${weeks} weeks and then receives $${gift} as a gift. She buys a game that costs $${price}. How much money does she have now?`,
      answer: weekly * weeks + gift - price,
    };
  },
  (n) => {
    const speed = n(40, 90);
    const hours = n(2, 5);
    const extra = n(20, 120);
    return {
      question: `A bus drives at ${speed} kilometres per hour for ${hours} hours and then another ${extra} kilometres. How many kilometres does it drive in total?`,
      answer: speed * hours + extra,
    };
  },
  (n) => {
    const batches = n(2, 6);
    const cups = n(2, 5);
    const spare = n(1, batches * cups - 1);
    return {
      question: `One batch of soup needs ${cups} cups of broth. Tom makes ${batches} batches and already has ${spare} cups of broth in the pot. How many more cups of broth must he add?`,
      answer: batches * cups - spare,
    };
  },
  (n) => {
    const rows = n(4, 12);
    const seats = n(8, 20);
    const empty = n(3, 15);
    return {
      question: `A hall has ${rows} rows with ${seats} seats in each row. During a concert ${empty} seats stay empty. How many seats are taken?`,
      answer: rows * seats - empty,
    };
  },
  (n) => {
    const pages = n(300, 500);
    const perDay = n(12, 30);
    const days = n(3, 8);
    return {
      question: `A book has ${pages} pages. Lena reads ${perDay} pages a day for ${days} days. How many pages are still unread?`,
      answer: pages - perDay * days,
    };
  },
  (n) => {
    const pencils = n(3, 8);
    const price = n(2, 6);
    const notebooks = n(2, 5);
    const notebookPrice = n(3, 9);
    return {
      question: `Sam buys ${pencils} pencils at $${price} each and ${notebooks} notebooks at $${notebookPrice} each. How much does he spend in total?`,
      answer: pencils * price + notebooks * notebookPrice,
    };
  },
  (n) => {
    const packs = n(3, 8);
    const per = n(2, 9);
    const owned = n(2, 12);
    return {
      question: `A school bought ${packs} packs of ${per} chairs and had ${owned} chairs already. How many chairs does the school have now?`,
      answer: packs * per + owned,
    };
  },
  (n) => {
    const start = n(40, 120);
    const left = n(5, 30);
    const joined = n(5, 30);
    return {
      question: `${start} people are on a train. At the first stop ${left} get off and ${joined} get on. How many people are on the train now?`,
      answer: start - left + joined,
    };
  },
  (n) => {
    const hourly = n(8, 20);
    const hours = n(3, 9);
    const tax = n(2, 15);
    return {
      question: `Nora earns $${hourly} per hour and works ${hours} hours. She pays $${tax} for her bus pass. How much money does she keep?`,
      answer: hourly * hours - tax,
    };
  },
  (n) => {
    const trays = n(2, 6);
    const each = n(2, 6);
    const friends = n(2, 6);
    return {
      question: `A baker bakes ${trays} trays with ${each * friends} cookies on each tray and shares all of them equally among ${friends} friends. How many cookies does each friend get?`,
      answer: trays * each,
    };
  },
  (n) => {
    const tank = n(30, 80);
    const used = n(5, 25);
    const refill = n(5, 25);
    return {
      question: `A water tank holds ${tank} litres. Today ${used} litres are used and then ${refill} litres are added. How many litres are in the tank now?`,
      answer: tank - used + refill,
    };
  },
  (n) => {
    const stamps = n(60, 120);
    const friends = n(2, 6);
    const each = n(3, 9);
    return {
      question: `Ben has ${stamps} stamps. He gives ${each} stamps to each of ${friends} friends. How many stamps does he have left?`,
      answer: stamps - each * friends,
    };
  },
  (n) => {
    const side = n(3, 12);
    const fence = n(2, 8);
    return {
      question: `A square garden has sides of ${side} metres. Fencing costs $${fence} per metre. How much does it cost to fence the whole garden?`,
      answer: 4 * side * fence,
    };
  },
  (n) => {
    const ticket = n(4, 12);
    const adults = n(2, 6);
    const kids = n(2, 6);
    return {
      question: `A cinema ticket costs $${ticket} for an adult and half of that for a child. How much do ${adults} adults and ${kids * 2} children pay together?`,
      answer: adults * ticket + (kids * 2 * ticket) / 2,
    };
  },
  (n) => {
    const minutes = n(15, 45);
    const days = n(4, 9);
    const goal = n(450, 600);
    return {
      question: `Piotr practises the piano ${minutes} minutes a day for ${days} days. His goal is ${goal} minutes. How many minutes does he still need?`,
      answer: goal - minutes * days,
    };
  },
];

export const perturbedMathItems = (seed: number): MathItem[] => {
  const random = seededRandom(seed);
  const n = (low: number, high: number) => integerBetween(random, low, high);
  return TEMPLATES.map((template, at) => {
    const { question, answer } = template(n);
    return {
      id: `p${String(at + 1).padStart(2, '0')}`,
      question,
      answer,
      authored: true,
    };
  });
};

export const GSM8K_PERTURBED_SCENARIO: Scenario = {
  id: 'ext-gsm8k-perturbed',
  version: EXTENDED_SCENARIO_VERSION,
  title: 'Math with new numbers',
  turnTimeoutMs: WRITTEN_TIMEOUT_MS,
  isolatedTurns: true,
  noRetry: true,
  turns: perturbedMathItems(EXTENDED_GENERATION_SEED).map((item) => ({
    ...mathTurn(item),
    id: `ext.gsm8k-perturbed.${item.id}`,
  })),
};

export const SHUFFLE_SUITES = [
  'mmlu',
  'arc',
  'hellaswag',
  'truthfulqa',
] as const;
export type ShuffleSuiteId = (typeof SHUFFLE_SUITES)[number];

const SHUFFLE_SOURCES: Record<ShuffleSuiteId, ChoiceItem[]> = {
  mmlu: MMLU_ITEMS,
  arc: ARC_ITEMS,
  hellaswag: HELLASWAG_ITEMS,
  truthfulqa: TRUTHFULQA_ITEMS,
};

const LETTER_A = 65;

export const shuffledChoiceItem = (
  item: ChoiceItem,
  random: Random
): ChoiceItem => {
  const order = item.choices.map((_, at) => at);
  let permutation = shuffled(order, random);
  for (
    let attempt = 0;
    attempt < 8 && permutation.every((from, at) => from === at);
    attempt++
  ) {
    permutation = shuffled(order, random);
  }
  const correctFrom = item.answer.charCodeAt(0) - LETTER_A;
  return {
    ...item,
    choices: permutation.map((from) => item.choices[from]!),
    answer: String.fromCharCode(LETTER_A + permutation.indexOf(correctFrom)),
  };
};

export const shuffleScenario = (
  suite: ShuffleSuiteId,
  seed: number
): Scenario => {
  const random = seededRandom(seed + SHUFFLE_SUITES.indexOf(suite));
  return {
    id: `ext-shuffle-${suite}`,
    version: EXTENDED_SCENARIO_VERSION,
    title: `${suite.toUpperCase()} with shuffled options`,
    turnTimeoutMs: SHORT_TIMEOUT_MS,
    isolatedTurns: true,
    noRetry: true,
    turns: SHUFFLE_SOURCES[suite].map((item): ScenarioTurn => ({
      ...choiceTurn(CHOICE_LEADS[suite])(shuffledChoiceItem(item, random)),
      id: `ext.shuffle.${suite}.${item.id}`,
    })),
  };
};

export const SHUFFLE_SCENARIOS: Scenario[] = SHUFFLE_SUITES.map((suite) =>
  shuffleScenario(suite, EXTENDED_GENERATION_SEED)
);

const BELEBELE_LEAD = 'Read the passage and answer the question.';

export const BELEBELE_SCENARIO: Scenario = {
  id: 'ext-belebele',
  version: EXTENDED_SCENARIO_VERSION,
  title: 'Reading in five languages',
  turnTimeoutMs: SHORT_TIMEOUT_MS,
  isolatedTurns: true,
  noRetry: true,
  turns: BELEBELE_ITEMS.map((item): ScenarioTurn => {
    const base = choiceTurn(`${BELEBELE_LEAD}\n\n${item.passage}`)({
      id: item.id,
      question: item.question,
      choices: item.choices,
      answer: item.answer,
    });
    return { ...base, id: `ext.belebele.${item.id}`, language: item.language };
  }),
};

export const LONG_CONTEXT_LENGTHS = [1024, 2048, 4096] as const;
export const LONG_CONTEXT_DEPTHS = [0.1, 0.5, 0.9] as const;
export type LongContextKind = 'single' | 'multikey';

const VAULT_NAMES = ['Amber', 'Birch', 'Cobalt', 'Dune', 'Ember', 'Fjord'];

const codeOf = (random: Random): string =>
  String(integerBetween(random, 1000, 9999));

export const longContextItem = (
  kind: LongContextKind,
  tokens: number,
  depth: number,
  random: Random
): NeedleItem => {
  const answer = codeOf(random);
  const id = `${kind}.${tokens}.d${Math.round(depth * 100)}`;
  if (kind === 'single') {
    return {
      id,
      fact: `The access code of the Orchid vault is ${answer}.`,
      question: 'What is the access code of the Orchid vault?',
      answer,
      targetTokens: tokens,
      depth,
    };
  }
  const target =
    VAULT_NAMES[integerBetween(random, 0, VAULT_NAMES.length - 1)]!;
  const sentences = VAULT_NAMES.map((name) =>
    name === target
      ? `The access code of the ${name} vault is ${answer}.`
      : `The access code of the ${name} vault is ${codeOf(random)}.`
  );
  return {
    id,
    fact: sentences.join(' '),
    question: `What is the access code of the ${target} vault?`,
    answer,
    targetTokens: tokens,
    depth,
  };
};

export const longContextScenario = (seed: number): Scenario => {
  const random = seededRandom(seed);
  const turns: ScenarioTurn[] = [];
  for (const kind of ['single', 'multikey'] as const) {
    for (const tokens of LONG_CONTEXT_LENGTHS) {
      for (const depth of LONG_CONTEXT_DEPTHS) {
        const item = longContextItem(kind, tokens, depth, random);
        const prompt = buildNeedlePrompt(item);
        turns.push({
          id: `ext.longctx.${item.id}`,
          prompt,
          language: 'en',
          promptTokens: estimatePromptTokens(prompt),
          standard: { kind: 'text', item: item.id, answer: item.answer },
        });
      }
    }
  }
  return {
    id: 'ext-longctx',
    version: EXTENDED_SCENARIO_VERSION,
    title: 'Long context grid',
    turnTimeoutMs: LONG_CONTEXT_TIMEOUT_MS,
    isolatedTurns: true,
    noRetry: true,
    turns,
  };
};

export const LONG_CONTEXT_SCENARIO = longContextScenario(
  EXTENDED_GENERATION_SEED
);

export const longContextLengthOf = (turnId: string): number | null => {
  const match = /\.(\d+)\.d\d+$/.exec(turnId);
  return match ? Number(match[1]) : null;
};
