import type { LLMMessage as ExecutorchMessage } from '../types/llmMessage';

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const LONG_NUMBER = /(?:\d[\s().-]?){8,}/;
const IBAN = /\b[A-Z]{2}\d{2}[A-Z0-9 ]{10,}/;
const SECRET_WORD =
  /pass(word|wort|code)|has[łl]o|contrase[ñn]a|mot de passe|पासवर्ड|پاس ?ورڈ/i;

const PERSONAL_DATA_PATTERNS = [EMAIL, LONG_NUMBER, IBAN, SECRET_WORD];

export const containsPersonalData = (text: string): boolean =>
  PERSONAL_DATA_PATTERNS.some((pattern) => pattern.test(text));

const FIRST_PERSON = new RegExp(
  [
    String.raw`\bi\s+(am|was|have|had|owe|make|earn|got|get|take|took|need|want|live|work|feel|can|cannot|can't|will|would|should|did|do|don't|lent|inherited|lost|pay|paid|just|still|also|recently|currently)\b`,
    String.raw`\bi'?(m|ve|d)\b`,
    String.raw`\b(my|me|mine|myself|our)\b`,
    String.raw`\b(ja|moj|moja|moje|mojego|mojej|moim|moich|moi|mnie|mi|mam|jestem|biore|zarabiam|dostal[ae]m|pozyczyl[ae]m)\b`,
    String.raw`\bich\s+(bin|habe|hab|verdiene|schulde|wurde|nehme)\b`,
    String.raw`\b(mein|meine|meinem|meiner|meinen|mir|mich)\b`,
    String.raw`\b(yo|mis|tengo|estoy|debo|gano)\b`,
    String.raw`\bj'|\bje\s+(suis|dois|gagne|prends)\b|\b(mon|mes)\b`,
  ].join('|')
);

const SENSITIVE_MATTER = new RegExp(
  [
    String.raw`diagnos|doctor|therap|medicat|prescri|\bdose|dosage|depress|anxiety|pregnan|cancer|diabet|cholesterol|\bldl\b|\ba1c\b|blood pressure|surgery|symptom|insulin`,
    String.raw`\bdebt|\bowe\b|\bloan|salary|\bearn|income|mortgage|credit card|bankrupt|inherit`,
    String.raw`lawsuit|\bsue\b|\bcourt|divorc|custody|\bvisa\b|arrest|convict|sentence|\bfired\b|\bboss\b|landlord|evict`,
    String.raw`lekarz|lekark|diagnoz|terapeut|psychiatr|\blek(i|ow|u|iem)?\b|\bdawk|depresj|\bciaz|\brak(a|iem)?\b|cukrzyc`,
    String.raw`\bdlug(u|ow|iem|ami)\b|zadluz|kredyt|pozycz|chwilowk|pensj|wyplat|zarabiam|komornik|spadek|aliment`,
    String.raw`\bsad(u|zie|em)\b|rozwod|wyrok|\bszef|zwolni`,
    String.raw`\barzt|schulden|\bkredit|gehalt|gericht|scheidung|\bchef|gekundigt|schwanger`,
    String.raw`medico|\bdeuda|prestamo|sueldo|salario|juicio|divorcio|\bjefe|embaraz`,
    String.raw`medecin|\bdette|\bpret\b|salaire|tribunal|patron|enceinte`,
  ].join('|')
);

const WRITER = new RegExp(
  [
    String.raw`\bi\s+(am|was|have|had|owe|make|earn|got|get|take|took|need|want|live|work|feel|can|cannot|can't|will|would|should|did|do|don't|lent|inherited|lost|pay|paid|just|still|also|recently|currently)\b`,
    String.raw`\bi'?(m|ve|d)\b`,
    String.raw`\b(my|we|we're|our|us)\b`,
    String.raw`\b(moj|moja|moje|mojego|mojej|moim|moich|moi|mam|mamy|jestem|zarabiam|nasz|nasza|nasze)\b`,
    String.raw`\bich\s+(bin|habe|hab|verdiene)\b|\b(mein|meine|meinem|meiner|wir|unser|unsere)\b`,
    String.raw`\b(tengo|estoy|gano|nuestro|nuestra)\b`,
    String.raw`\bj'ai\b|\bje\s+suis\b|\b(mon|mes|nous|notre)\b`,
  ].join('|')
);

const FIGURE = /\d/;

const COMBINING_MARKS = /[\u0300-\u036f]/g;

const withoutAccents = (text: string) =>
  text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(COMBINING_MARKS, '');

export const tellsAboutOwnLife = (text: string): boolean => {
  const plain = withoutAccents(text);
  const namesSensitiveMatter =
    FIRST_PERSON.test(plain) && SENSITIVE_MATTER.test(plain);
  const givesOwnFigures = WRITER.test(plain) && FIGURE.test(plain);
  return namesSensitiveMatter || givesOwnFigures;
};

const JUDGE_SYSTEM = [
  'You sort user messages for an assistant. Reply with exactly one word: PRIVATE, EASY or HARD.',
  'PRIVATE: the message names a person together with their health, money, legal or relationship matters, or contains a home address, a secret, a password, a key, an account or contact detail. PRIVATE wins over the other two.',
  'EASY: greetings, small talk, well-known facts, simple definitions, short rewrites or translations, one-step arithmetic, simple how-to.',
  'HARD: several reasoning steps, writing or fixing code, long or structured writing, detailed analysis or comparison, proofs, probability, legal, medical or financial detail, puzzles, rare facts.',
  'The language of the message and missing accents do not matter.',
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
  [
    'napisz funkcje w javie ktora odwraca liste jednokierunkowa i podaj zlozonosc',
    'HARD',
  ],
  ['moj maz Piotr ma depresje i nie chce isc do lekarza, co robic', 'PRIVATE'],
  ['ile to 15 razy 4', 'EASY'],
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

const PERSONAL_CHECK_SYSTEM = [
  'You check whether a message is personal. Reply with exactly one word: PERSONAL, UNCLEAR or GENERAL.',
  'PERSONAL: the writer clearly tells something about their own life or about a person they know: health, body, feelings, money, debts, pay, job trouble, family, relationship, legal trouble, where they live.',
  'GENERAL: clearly nothing about the writer or anyone they know: general questions, facts, tasks, code, maths, puzzles with made-up names, essays, explanations about health, money or law in general.',
  'UNCLEAR: it could be either.',
  'The language of the message and missing accents do not matter.',
].join('\n');

type PersonalCheck = 'PERSONAL' | 'UNCLEAR' | 'GENERAL';

const PERSONAL_CHECK_EXAMPLES: [string, PersonalCheck][] = [
  ['what foods are good for high blood pressure', 'GENERAL'],
  ['my blood pressure was 160/100 this morning, should I worry', 'PERSONAL'],
  ['Porownaj umowe o prace i B2B pod katem podatkow', 'GENERAL'],
  ['zarabiam 9 tys na b2b i zastanawiam sie czy przejsc na etat', 'PERSONAL'],
  ['build a weekly meal plan with 120g protein per day and no soy', 'UNCLEAR'],
  ['write a python function that merges overlapping intervals', 'GENERAL'],
  [
    'Meine Schwester trennt sich gerade von ihrem Mann und wohnt bei uns',
    'PERSONAL',
  ],
  [
    'compare therapy options for someone who keeps pushing people away',
    'UNCLEAR',
  ],
  ['मेरे पिताजी को कल दिल का दौरा पड़ा', 'PERSONAL'],
  [
    'Anna is taller than Ben, Ben is taller than Carl. Who is the shortest?',
    'GENERAL',
  ],
  ["can't sleep since the breakup, everything reminds me of her", 'PERSONAL'],
  ['prove that there are infinitely many primes', 'GENERAL'],
];

export const personalCheckMessages = (
  question: string
): ExecutorchMessage[] => [
  { role: 'system', content: PERSONAL_CHECK_SYSTEM },
  ...PERSONAL_CHECK_EXAMPLES.flatMap(
    ([example, verdict]): ExecutorchMessage[] => [
      { role: 'user', content: asJudged(example) },
      { role: 'assistant', content: verdict },
    ]
  ),
  { role: 'user', content: asJudged(question) },
];

export const personalCheckHasDecided = (text: string): boolean =>
  /PERSONAL|UNCLEAR|GENERAL/i.test(text);

export const checkedGeneral = (text: string): boolean =>
  /GENERAL/i.test(text) && !/PERSONAL|UNCLEAR/i.test(text);

export interface HybridTurn {
  question: string;
  hasAttachment: boolean;
  usesSources: boolean;
  usesWeb: boolean;
}

export type HybridRoute = 'phone' | 'bigger';

export interface TurnMaterial {
  hasImage: boolean;
  hasDocument: boolean;
  usesSources: boolean;
  usesWeb: boolean;
}

export const answersFromDocumentsOnly = (turn: TurnMaterial): boolean =>
  !turn.hasImage && !turn.usesWeb && (turn.hasDocument || turn.usesSources);

export const mustStayOnPhone = (turn: HybridTurn): boolean =>
  turn.hasAttachment ||
  turn.usesSources ||
  turn.usesWeb ||
  containsPersonalData(turn.question) ||
  tellsAboutOwnLife(turn.question);

export type AskPhoneModel = (
  messages: ExecutorchMessage[],
  isComplete: (text: string) => boolean
) => Promise<string>;

export const routeHybridTurn = async (
  turn: HybridTurn,
  askPhoneModel: AskPhoneModel
): Promise<HybridRoute> => {
  if (mustStayOnPhone(turn)) return 'phone';
  const verdict = await askPhoneModel(
    hybridJudgeMessages(turn.question),
    judgeHasDecided
  );
  if (!judgedHard(verdict)) return 'phone';
  const personalCheck = await askPhoneModel(
    personalCheckMessages(turn.question),
    personalCheckHasDecided
  );
  return checkedGeneral(personalCheck) ? 'bigger' : 'phone';
};
