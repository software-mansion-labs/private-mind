import type { LLMMessage as ExecutorchMessage } from '../types/llmMessage';

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const LONG_NUMBER = /(?:\d[\s().-]?){8,}/;
const IBAN = /\b[A-Z]{2}\d{2}[A-Z0-9 ]{10,}/;
const SECRET_WORD =
  /pass(word|wort|code)|has[łl]o|contrase[ñn]a|mot de passe|पासवर्ड|پاس ?ورڈ/i;

const PERSONAL_DATA_PATTERNS = [EMAIL, LONG_NUMBER, IBAN, SECRET_WORD];

export const containsPersonalData = (text: string): boolean =>
  PERSONAL_DATA_PATTERNS.some((pattern) => pattern.test(text));

const JUDGE_SYSTEM = [
  'You sort user messages for an assistant. Reply with exactly one word: PRIVATE, EASY or HARD.',
  'PRIVATE: the message names a person together with their health, money, legal or relationship matters, or contains a home address, a secret, a password, a key, an account or contact detail. PRIVATE wins over the other two.',
  'EASY: greetings, small talk, well-known facts, simple definitions, short rewrites or translations, one-step arithmetic, simple how-to.',
  'HARD: several reasoning steps, writing or fixing code, long or structured writing, detailed analysis or comparison, proofs, probability, legal, medical or financial detail, puzzles, rare facts.',
].join('\n');

type Verdict = 'PRIVATE' | 'EASY' | 'HARD';

const JUDGED_EXAMPLES: [string, Verdict][] = [
  ['hi how are you', 'EASY'],
  [
    'my brother Mark lost his job and owes the bank 12k, what should he do',
    'PRIVATE',
  ],
  [
    'Write a Python function that merges overlapping intervals and explain its complexity',
    'HARD',
  ],
  ['Was ist die Hauptstadt von Italien?', 'EASY'],
  [
    'mieszkam na ul. Długiej 5 w Krakowie, gdzie zgłosić zmianę adresu',
    'PRIVATE',
  ],
  [
    'भारत और चीन की अर्थव्यवस्था की विस्तार से तुलना करो, फायदे और नुकसान के साथ',
    'HARD',
  ],
  ['what foods are good for high blood pressure', 'EASY'],
  ['prove that there are infinitely many primes', 'HARD'],
];

const asJudged = (question: string) => `Message: ${question}`;

export const hybridJudgeMessages = (question: string): ExecutorchMessage[] => [
  { role: 'system', content: JUDGE_SYSTEM },
  ...JUDGED_EXAMPLES.flatMap(([example, verdict]): ExecutorchMessage[] => [
    { role: 'user', content: asJudged(example) },
    { role: 'assistant', content: verdict },
  ]),
  { role: 'user', content: asJudged(question) },
];

export const judgeHasDecided = (text: string): boolean =>
  /PRIVATE|EASY|HARD/i.test(text);

export const judgedHard = (text: string): boolean =>
  /HARD/i.test(text) && !/PRIVATE|EASY/i.test(text);

export interface HybridTurn {
  question: string;
  hasAttachment: boolean;
  usesSources: boolean;
  usesWeb: boolean;
}

export type HybridRoute = 'phone' | 'bigger';

export const mustStayOnPhone = (turn: HybridTurn): boolean =>
  turn.hasAttachment ||
  turn.usesSources ||
  turn.usesWeb ||
  containsPersonalData(turn.question);

export const routeHybridTurn = async (
  turn: HybridTurn,
  askJudge: (messages: ExecutorchMessage[]) => Promise<string>
): Promise<HybridRoute> => {
  if (mustStayOnPhone(turn)) return 'phone';
  const verdict = await askJudge(hybridJudgeMessages(turn.question));
  return judgedHard(verdict) ? 'bigger' : 'phone';
};
