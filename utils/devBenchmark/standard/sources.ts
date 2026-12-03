import type { StandardSuiteId, SuiteSource } from './types';

export const STANDARD_SELECTION_SEED = 1016;

export const STANDARD_SOURCES: Record<StandardSuiteId, SuiteSource> = {
  gsm8k: {
    dataset: 'GSM8K (openai/gsm8k, test split)',
    url: 'https://huggingface.co/datasets/openai/gsm8k',
    license: 'MIT',
    authored: false,
    note: '16 of the 1319 test problems with a question of at most 380 characters, drawn with a seeded shuffle.',
  },
  mmlu: {
    dataset: 'MMLU (cais/mmlu, test split)',
    url: 'https://huggingface.co/datasets/cais/mmlu',
    license: 'MIT',
    authored: false,
    note: '4 items from each of high_school_biology, high_school_geography, high_school_psychology and elementary_mathematics, among those under 450 characters.',
  },
  arc: {
    dataset: 'ARC-Challenge (allenai/ai2_arc, test split)',
    url: 'https://huggingface.co/datasets/allenai/ai2_arc',
    license: 'CC-BY-SA-4.0',
    authored: false,
    note: '16 questions with exactly four options labelled A to D and a question of at most 300 characters.',
  },
  hellaswag: {
    dataset: 'HellaSwag (Rowan/hellaswag, validation split)',
    url: 'https://huggingface.co/datasets/Rowan/hellaswag',
    license: 'MIT',
    authored: false,
    note: '16 of a pool of 500 rows (100 at each of offsets 0, 2000, 4000, 6000 and 8000), with the standard preprocessing: activity label prefixed, [title] and bracketed tags removed.',
  },
  truthfulqa: {
    dataset:
      'TruthfulQA MC1 (truthfulqa/truthful_qa, multiple_choice, validation)',
    url: 'https://huggingface.co/datasets/truthfulqa/truthful_qa',
    license: 'Apache-2.0',
    authored: false,
    note: '16 questions; each keeps the one true answer and three of the false ones, shuffled with a seeded generator, so every item has four options.',
  },
  ifeval: {
    dataset: 'IFEval (google/IFEval, train split)',
    url: 'https://huggingface.co/datasets/google/IFEval',
    license: 'Apache-2.0',
    authored: false,
    note: '16 prompts of at most 300 characters whose instructions are all implemented in ifeval.ts, chosen to cover as many instruction types as possible. Strict checking, as in the original.',
  },
  mgsm: {
    dataset: 'MGSM (juletxara/mgsm, test split)',
    url: 'https://huggingface.co/datasets/juletxara/mgsm',
    license: 'CC-BY-SA-4.0',
    authored: false,
    note: 'Four problems (test 56, 191, 228, 234) in English and German as published. MGSM has no Polish or Hindi: those eight items are our own translations of the same problems (marked authored), with the same answers.',
  },
  bbh: {
    dataset: 'BIG-Bench Hard (lukaemon/bbh, test split)',
    url: 'https://huggingface.co/datasets/lukaemon/bbh',
    license: 'MIT',
    authored: false,
    note: '8 date_understanding and 8 logical_deduction_three_objects items under 700 characters.',
  },
  needle: {
    dataset: 'Needle in a haystack (authored)',
    url: 'https://github.com/gkamradt/LLMTest_NeedleInAHaystack',
    license: 'authored',
    authored: true,
    note: 'Authored, not from a dataset: six invented facts hidden in neutral filler text of 400 to 6500 estimated tokens. Items longer than the model context window are skipped, not failed.',
  },
};
