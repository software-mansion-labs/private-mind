export type StandardSuiteId =
  | 'gsm8k'
  | 'mmlu'
  | 'arc'
  | 'hellaswag'
  | 'truthfulqa'
  | 'ifeval'
  | 'mgsm'
  | 'bbh'
  | 'needle';

export interface MathItem {
  id: string;
  question: string;
  answer: number;
  language?: string;
  authored?: boolean;
}

export interface ChoiceItem {
  id: string;
  question: string;
  choices: string[];
  answer: string;
  subject?: string;
}

export interface BbhItem {
  id: string;
  task: string;
  question: string;
  answer: string;
  optionCount: number;
}

export interface IfevalInstruction {
  id: string;
  kwargs: Record<string, unknown>;
}

export interface IfevalItem {
  id: string;
  prompt: string;
  instructions: IfevalInstruction[];
}

export interface NeedleItem {
  id: string;
  fact: string;
  question: string;
  answer: string;
  targetTokens: number;
  depth: number;
}

export interface SuiteSource {
  dataset: string;
  url: string;
  license: string;
  authored: boolean;
  note: string;
}

export type StandardExpectation =
  | { kind: 'number'; item: string; answer: number }
  | {
      kind: 'letter';
      item: string;
      answer: string;
      options: string[];
      choices?: string[];
    }
  | { kind: 'ifeval'; item: string; instructions: IfevalInstruction[] }
  | { kind: 'text'; item: string; answer: string };
