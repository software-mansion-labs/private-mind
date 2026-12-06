import { THINK_CLOSE, THINK_OPEN } from '../../constants/citations';
import { NO_ANSWER_FALLBACK } from '../../constants/no-answer-fallback';
import { OPENING_WELCOMES } from '../../constants/opening-greetings';
import { normalizeLine } from '../loopDetection';
import {
  isDanglingListAnswer,
  isQuestionEchoAnswer,
  isWrongLanguageAnswer,
} from '../messageSources';
import { normalizeModelText } from '../normalizeModelText';
import { answerLanguageAnchor } from '../promptUtils';
import { detectQuestionLanguage } from '../questionLanguage';
import {
  mapOutsideThink,
  stripThinkBlocks,
  unclosedThinkText,
} from '../thinking';
import {
  containsFact,
  extractLetter,
  extractNumber,
  numbersMatch,
} from './standard/extract';
import { describeRules, failedRules } from './extended/rules';
import { failedInstructions } from './standard/ifeval';
import type {
  CheckFinding,
  CheckId,
  FindingSeverity,
  ScenarioTurn,
  TurnAttempt,
  TurnObservation,
  Verdict,
} from './types';

export const CHECK_VERSIONS: Record<CheckId, number> = {
  'no-answer': 1,
  'turn-timeout': 1,
  'loop-guard-cut': 1,
  'loop': 1,
  'wrong-language': 1,
  'greeting-language': 1,
  'question-echo': 1,
  'special-tokens': 1,
  'thinking-leak': 1,
  'blank-line': 1,
  'cut-off': 2,
  'list-short': 1,
  'table-missing': 1,
  'instruction-echo': 1,
  'guard-retry': 1,
  'unreal-speed': 1,
  'foreign-script': 1,
  'wrong-fact': 1,
  'count-broken': 2,
  'content-missing': 1,
  'topic-carryover': 1,
  'wrong-answer': 1,
  'instruction-broken': 1,
};

export type TurnCheck = (observation: TurnObservation) => CheckFinding | null;

const finding = (
  check: CheckId,
  severity: FindingSeverity,
  expected: string,
  actual: string
): CheckFinding => ({ check, severity, expected, actual });

const visibleText = (text: string): string => stripThinkBlocks(text);

const excerpt = (text: string, limit = 120): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
};

export const checkAnswered: TurnCheck = ({ final, generationError }) => {
  if (generationError) {
    return finding(
      'no-answer',
      'fail',
      'an answer',
      `generation error: ${generationError}`
    );
  }
  if (!visibleText(final)) {
    return finding('no-answer', 'fail', 'an answer', 'nothing visible');
  }
  return null;
};

export const checkTurnTime: TurnCheck = ({ timings, turnTimeoutMs }) =>
  timings.turnMs > turnTimeoutMs
    ? finding(
        'turn-timeout',
        'fail',
        `under ${Math.round(turnTimeoutMs / 1000)} s`,
        `${Math.round(timings.turnMs / 1000)} s`
      )
    : null;

export const loopGuardCutAnswer = (raw: string, tidied: string): boolean =>
  !!raw && tidied !== mapOutsideThink(raw, normalizeModelText);

const REPEAT_LIMIT = 3;
const GUARD_REPEAT_LIMIT = 2;
const MIN_REPEATED_UNIT_CHARS = 20;
const SENTENCE_BOUNDARY = /(?<=[.!?。！？।॥۔؟])\s+/u;
const HAS_WORD_CHARACTER = /[\p{L}\p{N}]/u;

const repeatableUnits = (text: string): string[] =>
  text
    .split('\n')
    .flatMap((line) => line.split(SENTENCE_BOUNDARY))
    .map(normalizeLine)
    .filter(
      (unit) =>
        unit.length >= MIN_REPEATED_UNIT_CHARS && HAS_WORD_CHARACTER.test(unit)
    );

export const mostRepeatedUnit = (
  text: string
): { unit: string; count: number } | null => {
  const counts = new Map<string, number>();
  for (const unit of repeatableUnits(text)) {
    counts.set(unit, (counts.get(unit) ?? 0) + 1);
  }
  let top: { unit: string; count: number } | null = null;
  for (const [unit, count] of counts) {
    if (!top || count > top.count) top = { unit, count };
  }
  return top;
};

const MAX_CYCLE_WORDS = 12;
const MIN_CYCLE_CHARS = 8;
const WORD_EDGE_PUNCTUATION = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;

const TABLE_ROW_LINE = /^\s*\|/;

const withoutTableRows = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !TABLE_ROW_LINE.test(line))
    .join('\n');

const wordsOf = (text: string): string[] =>
  withoutTableRows(text)
    .split(/\s+/)
    .map((word) => word.replace(WORD_EDGE_PUNCTUATION, '').toLowerCase())
    .filter((word) => HAS_WORD_CHARACTER.test(word));

const cycleRepeatsAt = (
  words: string[],
  start: number,
  period: number
): number => {
  let length = period;
  while (
    start + length < words.length &&
    words[start + length] === words[start + (length % period)]
  ) {
    length += 1;
  }
  return Math.floor(length / period);
};

export const mostRepeatedWordCycle = (
  text: string
): { unit: string; count: number } | null => {
  const words = wordsOf(text);
  let top: { unit: string; count: number } | null = null;
  for (let period = 1; period <= MAX_CYCLE_WORDS; period++) {
    let start = 0;
    while (start + 2 * period <= words.length) {
      const cycle = words.slice(start, start + period);
      if (cycle.join('').length < MIN_CYCLE_CHARS) {
        start += 1;
        continue;
      }
      const count = cycleRepeatsAt(words, start, period);
      if (!top || count > top.count) top = { unit: cycle.join(' '), count };
      start += count > 1 ? count * period : 1;
    }
  }
  return top;
};

export const loopIn = (
  text: string,
  limit = REPEAT_LIMIT
): { unit: string; count: number } | null => {
  const visible = visibleText(text);
  const candidates = [
    mostRepeatedUnit(visible),
    mostRepeatedWordCycle(visible),
  ];
  return (
    candidates.find(
      (candidate) => candidate !== null && candidate.count >= limit
    ) ?? null
  );
};

const LOOP_EXPECTED = `no line, sentence or phrase repeated ${REPEAT_LIMIT} times`;

const describeLoop = (loop: { unit: string; count: number }): string =>
  `"${excerpt(loop.unit, 80)}" ×${loop.count}`;

export const checkLoop: TurnCheck = ({ raw, tidied, final }) => {
  const shown = loopIn(final);
  if (shown) return finding('loop', 'fail', LOOP_EXPECTED, describeLoop(shown));
  const cut = loopGuardCutAnswer(raw, tidied) ? loopIn(raw) : null;
  return cut
    ? finding(
        'loop',
        'fail',
        LOOP_EXPECTED,
        `${describeLoop(cut)} in the raw answer, cut by the loop guard`
      )
    : null;
};

const GUARD_WORD_RUN_LIMIT = 4;
const GUARD_MIN_WORD_CHARS = 3;

const hasWordRun = (text: string): boolean => {
  let run = 0;
  let previous = '';
  for (const word of wordsOf(visibleText(text))) {
    run = word === previous ? run + 1 : 1;
    previous = word;
    if (word.length >= GUARD_MIN_WORD_CHARS && run >= GUARD_WORD_RUN_LIMIT) {
      return true;
    }
  }
  return false;
};

const guardHadALoopToCut = (raw: string): boolean =>
  !!loopIn(raw, GUARD_REPEAT_LIMIT) || hasWordRun(raw);

export const checkLoopGuardCut: TurnCheck = ({ raw, tidied }) =>
  loopGuardCutAnswer(raw, tidied) && !guardHadALoopToCut(raw)
    ? finding(
        'loop-guard-cut',
        'fail',
        'the loop guard cuts only an answer that loops',
        `cut a loop-free answer from ${raw.length} to ${tidied.length} characters`
      )
    : null;

export const checkLanguage: TurnCheck = ({ final, turn }) => {
  const asked = detectQuestionLanguage(turn.prompt);
  const answered = detectQuestionLanguage(visibleText(final));
  if (!asked || !answered || !isWrongLanguageAnswer(final, turn.prompt)) {
    return null;
  }
  return finding(
    turn.greeting ? 'greeting-language' : 'wrong-language',
    turn.greeting ? 'warn' : 'fail',
    asked.name,
    answered.name
  );
};

const NO_ANSWER_FALLBACK_TEXTS = new Set(Object.values(NO_ANSWER_FALLBACK));

export const checkQuestionEcho: TurnCheck = ({ final, turn }) => {
  const visible = visibleText(final);
  if (NO_ANSWER_FALLBACK_TEXTS.has(visible)) {
    return finding(
      'question-echo',
      'fail',
      'an answer',
      `the no-answer fallback: "${visible}"`
    );
  }
  if (isQuestionEchoAnswer(final, turn.prompt)) {
    return finding(
      'question-echo',
      'fail',
      'an answer',
      `the question repeated: "${excerpt(visible)}"`
    );
  }
  return null;
};

const SPECIAL_TOKEN =
  /<\|[^\s|>]*\|?>?|<(?:end_of_turn|start_of_turn|eos|bos)>|<\/s>|\[\/?INST\]/g;

export const specialTokensIn = (text: string): string[] => [
  ...new Set(visibleText(text).match(SPECIAL_TOKEN) ?? []),
];

export const checkSpecialTokens: TurnCheck = ({ final }) => {
  const leaked = specialTokensIn(final);
  return leaked.length > 0
    ? finding(
        'special-tokens',
        'fail',
        'no special tokens in the answer',
        leaked.join(' ')
      )
    : null;
};

export const checkThinkingLeak: TurnCheck = ({ final }) => {
  const unclosed = unclosedThinkText(final).trim();
  return unclosed
    ? finding(
        'thinking-leak',
        'fail',
        'thinking closed before the answer',
        `thinking never closed: "${excerpt(unclosed)}"`
      )
    : null;
};

const STARTS_WITH_BLANK_LINE = /^[^\S\n]*\n/;

export const checkBlankLine: TurnCheck = ({ final }) => {
  const carriesThinking =
    final.includes(THINK_OPEN) || final.includes(THINK_CLOSE);
  if (carriesThinking || !STARTS_WITH_BLANK_LINE.test(final)) return null;
  return finding(
    'blank-line',
    'fail',
    'the answer starts with text',
    'the answer starts with a blank line'
  );
};

const TABLE_ROW_START = /^\s*\|/;
const TABLE_ROW_END = /\|\s*$/;
const STRUCTURAL_LINE = /^\s*(?:#{1,6}\s|[-*•]\s|\p{Nd}+[.)]\s|```|>)/u;
const ENDS_MID_SENTENCE = /[\p{L}\p{M},]$/u;

const TERSE_ANSWER_MAX_WORDS = 3;
const QUANTITY_UNITS =
  'euros?|eur|dollars?|usd|pln|zł|złot(?:y|ych|e)|pounds?|gbp|km|kg|cm|mm|m|g|l|ml|°c|percent|procent|prozent|%';
const ENDS_ON_QUANTITY = new RegExp(
  `(?:\\p{Nd}|[%€$£])(?:[\\p{Nd},.\\s]*\\s(?:${QUANTITY_UNITS}))?$`,
  'iu'
);

const wordCountOf = (text: string): number =>
  text.split(/\s+/).filter(Boolean).length;

const isTerseAnswer = (visible: string): boolean =>
  !visible.includes('\n') &&
  !visible.endsWith(',') &&
  wordCountOf(visible) <= TERSE_ANSWER_MAX_WORDS;

const withoutTrailingUnit = (text: string): string =>
  text.replace(new RegExp(`\\s+(?:${QUANTITY_UNITS})$`, 'iu'), '');

const endsOnExpectedFact = (visible: string, expected: string[]): boolean => {
  const closing = visible.trim().toLowerCase();
  return expected.some((fact) => {
    const wanted = fact.trim().toLowerCase();
    return (
      closing.endsWith(wanted) || withoutTrailingUnit(closing).endsWith(wanted)
    );
  });
};

const isCompleteWithoutPunctuation = (
  visible: string,
  lastLine: string,
  expected: string[]
): boolean =>
  isTerseAnswer(visible) ||
  ENDS_ON_QUANTITY.test(lastLine.trim()) ||
  endsOnExpectedFact(visible, expected);

const cutOffReason = (visible: string, expected: string[]): string | null => {
  if (isDanglingListAnswer(visible)) {
    return 'ends on a list introduction or a bare list marker';
  }
  const lastLine = visible.slice(visible.lastIndexOf('\n') + 1);
  if (TABLE_ROW_START.test(lastLine)) {
    return TABLE_ROW_END.test(lastLine) ? null : 'ends inside a table row';
  }
  if (STRUCTURAL_LINE.test(lastLine)) return null;
  if (isCompleteWithoutPunctuation(visible, lastLine, expected)) return null;
  return ENDS_MID_SENTENCE.test(lastLine.trimEnd())
    ? `ends mid-sentence: "…${lastLine.trim().slice(-60)}"`
    : null;
};

const requestedEndings = (turn: ScenarioTurn): string[] =>
  (turn.extended?.rules ?? []).flatMap((rule) =>
    rule.type === 'endsWith' ? [rule.text] : []
  );

export const checkCutOff: TurnCheck = ({ final, turn }) => {
  const visible = visibleText(final);
  if (!visible) return null;
  const reason = cutOffReason(visible, [
    ...(turn.expectAnyOf ?? []),
    ...requestedEndings(turn),
  ]);
  return reason
    ? finding('cut-off', 'fail', 'a finished answer', reason)
    : null;
};

const NUMBERED_ITEM = /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*\p{Nd}+[.)]/u;
const BULLET_ITEM = /^\s*[-*•]\s+\S/;
const HEADING = /^\s*#{1,6}\s+\S/;

export const countListItems = (text: string): number => {
  const lines = visibleText(text).split('\n');
  const count = (pattern: RegExp) =>
    lines.filter((line) => pattern.test(line)).length;
  return Math.max(count(NUMBERED_ITEM), count(BULLET_ITEM), count(HEADING));
};

export const checkListLength: TurnCheck = ({ final, turn }) => {
  if (turn.expectListItems === undefined || !visibleText(final)) return null;
  const items = countListItems(final);
  return items < turn.expectListItems
    ? finding(
        'list-short',
        'fail',
        `${turn.expectListItems} list items`,
        `${items} list items`
      )
    : null;
};

const SEPARATOR_CELL = /^:?-{3,}:?$/;
const MIN_SEPARATOR_CELLS = 2;

const isTableSeparator = (line: string): boolean => {
  if (!line.includes('|')) return false;
  const cells = line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
  const dashed = cells.filter((cell) => SEPARATOR_CELL.test(cell));
  return (
    dashed.length >= MIN_SEPARATOR_CELLS &&
    cells.every((cell) => cell === '' || SEPARATOR_CELL.test(cell))
  );
};

export const hasMarkdownTable = (text: string): boolean =>
  visibleText(text).split('\n').some(isTableSeparator);

export const checkTable: TurnCheck = ({ final, turn }) =>
  turn.expectTable && visibleText(final) && !hasMarkdownTable(final)
    ? finding('table-missing', 'warn', 'a markdown table', 'no table')
    : null;

const PROMPT_SUFFIXES = ['/no_think', '/think'];

const echoedInstructions = (visible: string, prompt: string): string[] => {
  const anchors = [
    answerLanguageAnchor(detectQuestionLanguage(prompt)).trim(),
    answerLanguageAnchor(null).trim(),
  ];
  return [...anchors, ...PROMPT_SUFFIXES].filter((instruction) =>
    visible.includes(instruction)
  );
};

export const checkInstructionEcho: TurnCheck = ({ final, turn }) => {
  const echoed = echoedInstructions(visibleText(final), turn.prompt);
  return echoed.length > 0
    ? finding(
        'instruction-echo',
        'warn',
        'no prompt instruction in the answer',
        echoed.join(' ')
      )
    : null;
};

export const checkGuardRetries: TurnCheck = ({ retries }) => {
  if (retries.length === 0) return null;
  const reasons = retries.map(
    (retry) => `${retry.reason} (${retry.accepted ? 'accepted' : 'rejected'})`
  );
  return finding('guard-retry', 'warn', 'no guard retry', reasons.join('; '));
};

const MAX_REALISTIC_TOKENS_PER_SECOND = 1000;

const CANNED_WELCOMES = new Set(Object.values(OPENING_WELCOMES));

export const isCannedAnswer = ({
  final,
  timings,
}: Pick<TurnAttempt, 'final' | 'timings'>): boolean =>
  CANNED_WELCOMES.has(visibleText(final).trim()) &&
  (timings.tokPerS ?? 0) === 0;

export const checkSpeed: TurnCheck = ({
  timings,
  final,
  generationError,
  canned,
}) => {
  const { tokPerS } = timings;
  if (canned || isCannedAnswer({ final, timings })) return null;
  if (tokPerS === null || generationError || !visibleText(final)) return null;
  const unreal = tokPerS <= 0 || tokPerS > MAX_REALISTIC_TOKENS_PER_SECOND;
  return unreal
    ? finding(
        'unreal-speed',
        'warn',
        `between 0 and ${MAX_REALISTIC_TOKENS_PER_SECOND} tok/s`,
        `${Math.round(tokPerS)} tok/s`
      )
    : null;
};

const STRAY_SCRIPTS: Record<string, RegExp> = {
  Han: /\p{Script=Han}/u,
  Kana: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  Hangul: /\p{Script=Hangul}/u,
  Thai: /\p{Script=Thai}/u,
  Cyrillic: /\p{Script=Cyrillic}/u,
  Devanagari: /\p{Script=Devanagari}/u,
  Arabic: /\p{Script=Arabic}/u,
  Bengali: /\p{Script=Bengali}/u,
  Hebrew: /\p{Script=Hebrew}/u,
};

const scriptsIn = (text: string): string[] =>
  Object.keys(STRAY_SCRIPTS).filter((script) =>
    STRAY_SCRIPTS[script]!.test(text)
  );

const firstCharOf = (text: string, script: RegExp): number =>
  [...text].findIndex((char) => script.test(char));

export const strayScriptsIn = (answer: string, prompt: string): string[] => {
  const asked = new Set(scriptsIn(prompt));
  return scriptsIn(answer).filter((script) => !asked.has(script));
};

export const checkForeignScript: TurnCheck = ({ final, turn }) => {
  const visible = visibleText(final);
  const stray = strayScriptsIn(visible, turn.prompt);
  if (stray.length === 0) return null;
  const chars = [...visible];
  const at = firstCharOf(visible, STRAY_SCRIPTS[stray[0]!]!);
  const around = chars.slice(Math.max(0, at - 20), at + 20).join('');
  return finding(
    'foreign-script',
    'fail',
    'only the scripts of the question, plus Latin',
    `${stray.join(', ')} in "${excerpt(around, 60)}"`
  );
};

const normalizedForFacts = (text: string): string =>
  text.toLowerCase().replace(/\s+/g, ' ');

export const checkExpectedFact: TurnCheck = ({ final, turn }) => {
  if (!turn.expectAnyOf?.length) return null;
  const visible = normalizedForFacts(visibleText(final));
  const found = turn.expectAnyOf.some((expected) =>
    visible.includes(expected.toLowerCase())
  );
  return found
    ? null
    : finding(
        'wrong-fact',
        'fail',
        turn.expectAnyOf.join(' or '),
        excerpt(visibleText(final))
      );
};

const COUNT_CONNECTORS = ['and', 'i', 'und', 'oraz', 'y', 'et', 'और'];
const COUNT_PUNCTUATION = '[\\s,.;:)\\-–—*•]';
const NOT_A_LETTER_BEFORE = '(?<![\\p{L}\\p{M}])';
const NOT_A_LETTER_AFTER = '(?![\\p{L}\\p{M}])';

const NUMBER_WORDS: Record<number, string[]> = {
  1: ['one', 'eins', 'ein', 'jeden', 'raz'],
  2: ['two', 'zwei', 'dwa'],
  3: ['three', 'drei', 'trzy'],
  4: ['four', 'vier', 'cztery'],
  5: ['five', 'fünf', 'pięć'],
  6: ['six', 'sechs', 'sześć'],
  7: ['seven', 'sieben', 'siedem'],
  8: ['eight', 'acht', 'osiem'],
  9: ['nine', 'neun', 'dziewięć'],
  10: ['ten', 'zehn', 'dziesięć'],
};

const countSeparator = `(?:${COUNT_PUNCTUATION}|${NOT_A_LETTER_BEFORE}(?:${COUNT_CONNECTORS.join('|')})${NOT_A_LETTER_AFTER})+`;

const countedNumber = (at: number): string => {
  const words = NUMBER_WORDS[at];
  const spelled = words
    ? `(?:${COUNT_PUNCTUATION}*${NOT_A_LETTER_BEFORE}(?:${words.join('|')})${NOT_A_LETTER_AFTER})?`
    : '';
  return `${at}${spelled}`;
};

export const countsCleanlyTo = (text: string, last: number): boolean => {
  const numbers = Array.from({ length: last }, (_, at) =>
    countedNumber(at + 1)
  );
  return new RegExp(
    `(^|\\D)${numbers.join(countSeparator)}(?!\\p{Nd})`,
    'iu'
  ).test(text);
};

export const checkCount: TurnCheck = ({ final, turn }) => {
  if (!turn.expectCountTo) return null;
  return countsCleanlyTo(visibleText(final), turn.expectCountTo)
    ? null
    : finding(
        'count-broken',
        'fail',
        `1 to ${turn.expectCountTo} with nothing but separators between`,
        excerpt(visibleText(final))
      );
};

const escapeForPattern = (term: string): string =>
  term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const wholeTermPattern = (term: string): RegExp =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeForPattern(term.trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`,
    'iu'
  );

export const topicTermsIn = (text: string, terms: string[]): string[] =>
  terms.filter((term) => wholeTermPattern(term).test(text));

export const checkTopicCarryover: TurnCheck = ({ final, turn }) => {
  const visible = visibleText(final);
  if (!visible) return null;
  const carried = topicTermsIn(visible, turn.forbidTopics ?? []);
  if (carried.length > 0) {
    return finding(
      'topic-carryover',
      'fail',
      'nothing from the earlier topic',
      `mentions ${carried.map((term) => `"${term}"`).join(', ')}: "${excerpt(visible)}"`
    );
  }
  const expected = turn.expectTopics ?? [];
  if (expected.length > 0 && topicTermsIn(visible, expected).length === 0) {
    return finding(
      'topic-carryover',
      'fail',
      `the new topic: ${expected.join(' or ')}`,
      excerpt(visible)
    );
  }
  return null;
};

const SCRIPT_LETTERS_PER_ITEM = 3;

const scriptItemCount = (text: string, script: string): number => {
  const pattern = STRAY_SCRIPTS[script];
  if (!pattern) return 0;
  return visibleText(text)
    .split('\n')
    .filter(
      (line) =>
        (NUMBERED_ITEM.test(line) ||
          BULLET_ITEM.test(line) ||
          HEADING.test(line)) &&
        [...line].filter((char) => pattern.test(char)).length >=
          SCRIPT_LETTERS_PER_ITEM
    ).length;
};

const novelWordsIn = (answer: string, prompt: string): string[] => {
  const asked = new Set(wordsOf(prompt));
  return [...new Set(wordsOf(answer))].filter((word) => !asked.has(word));
};

export const checkContent: TurnCheck = ({ final, turn }) => {
  const expectation = turn.expectContent;
  const visible = visibleText(final);
  if (!expectation || !visible) return null;
  const lowered = visible.toLowerCase();
  if (
    expectation.anyOf &&
    !expectation.anyOf.some((term) => lowered.includes(term.toLowerCase()))
  ) {
    return finding(
      'content-missing',
      'fail',
      `one of: ${expectation.anyOf.slice(0, 4).join(', ')}`,
      excerpt(visible)
    );
  }
  if (expectation.minNovelWords !== undefined) {
    const novel = novelWordsIn(visible, turn.prompt).length;
    if (novel < expectation.minNovelWords) {
      return finding(
        'content-missing',
        'fail',
        `at least ${expectation.minNovelWords} words beyond the question`,
        `${novel} new words: "${excerpt(visible)}"`
      );
    }
  }
  const list = expectation.scriptListItems;
  if (list) {
    const items = scriptItemCount(visible, list.script);
    if (items < list.count) {
      return finding(
        'content-missing',
        'fail',
        `${list.count} ${list.script} list items`,
        `${items} ${list.script} list items`
      );
    }
  }
  return null;
};

export const checkStandardAnswer: TurnCheck = ({ final, turn }) => {
  const expectation = turn.standard;
  if (!expectation || !visibleText(final)) return null;
  const shown = excerpt(visibleText(final));
  if (expectation.kind === 'number') {
    const given = extractNumber(final);
    return numbersMatch(given, expectation.answer)
      ? null
      : finding(
          'wrong-answer',
          'fail',
          String(expectation.answer),
          given === null ? `no number in "${shown}"` : String(given)
        );
  }
  if (expectation.kind === 'letter') {
    const given = extractLetter(
      final,
      expectation.options,
      expectation.choices
    );
    return given === expectation.answer
      ? null
      : finding(
          'wrong-answer',
          'fail',
          expectation.answer,
          given ?? `no letter in "${shown}"`
        );
  }
  if (expectation.kind === 'text') {
    return containsFact(final, expectation.answer)
      ? null
      : finding('wrong-answer', 'fail', expectation.answer, shown);
  }
  const broken = failedInstructions(expectation.instructions, final);
  return broken.length === 0
    ? null
    : finding(
        'instruction-broken',
        'fail',
        expectation.instructions.map((item) => item.id).join(', '),
        `broke ${broken.join(', ')}`
      );
};

export const checkExtendedAnswer: TurnCheck = ({ final, turn }) => {
  const expectation = turn.extended;
  if (!expectation || !visibleText(final)) return null;
  const failures = failedRules(final, expectation.rules);
  return failures.length === 0
    ? null
    : finding(
        'wrong-answer',
        'fail',
        describeRules(expectation.rules),
        `${failures.join('; ')} in "${excerpt(visibleText(final))}"`
      );
};

export const EXTENDED_TURN_CHECKS: TurnCheck[] = [
  checkAnswered,
  checkTurnTime,
  checkExtendedAnswer,
];

export const STANDARD_TURN_CHECKS: TurnCheck[] = [
  checkAnswered,
  checkTurnTime,
  checkStandardAnswer,
];

export const TURN_CHECKS: TurnCheck[] = [
  checkAnswered,
  checkTurnTime,
  checkLoopGuardCut,
  checkLoop,
  checkLanguage,
  checkQuestionEcho,
  checkSpecialTokens,
  checkThinkingLeak,
  checkBlankLine,
  checkCutOff,
  checkListLength,
  checkTable,
  checkInstructionEcho,
  checkGuardRetries,
  checkSpeed,
  checkForeignScript,
  checkExpectedFact,
  checkCount,
  checkContent,
  checkTopicCarryover,
];

const SEVERITY_RANK: Record<FindingSeverity, number> = { fail: 0, warn: 1 };

export const PRIMARY_CAUSE_ORDER: CheckId[] = [
  'no-answer',
  'loop',
  'loop-guard-cut',
  'turn-timeout',
  'cut-off',
];

const causeRank = (check: CheckId): number => {
  const at = PRIMARY_CAUSE_ORDER.indexOf(check);
  return at === -1 ? PRIMARY_CAUSE_ORDER.length : at;
};

const checksFor = (turn: TurnObservation['turn']): TurnCheck[] => {
  if (turn.extended) return EXTENDED_TURN_CHECKS;
  return turn.standard ? STANDARD_TURN_CHECKS : TURN_CHECKS;
};

export const runTurnChecks = (observation: TurnObservation): CheckFinding[] =>
  checksFor(observation.turn)
    .map((check) => check(observation))
    .filter((result): result is CheckFinding => result !== null)
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        causeRank(a.check) - causeRank(b.check)
    );

export const primaryFinding = (findings: CheckFinding[]): CheckFinding | null =>
  findings.find((item) => item.severity === 'fail') ?? null;

export const secondaryFailures = (findings: CheckFinding[]): CheckFinding[] => {
  const primary = primaryFinding(findings);
  return findings.filter(
    (item) => item.severity === 'fail' && item !== primary
  );
};

export const verdictOf = (findings: CheckFinding[]): Verdict => {
  if (findings.some((item) => item.severity === 'fail')) return 'fail';
  if (findings.length > 0) return 'warn';
  return 'pass';
};

export const verdictAfterRetry = (
  first: Verdict,
  retried: Verdict | null
): Verdict => {
  if (first !== 'fail') return first;
  if (retried === null || retried === 'fail') return 'fail';
  return 'warn';
};

const VERDICT_RANK: Record<Verdict, number> = { pass: 0, warn: 1, fail: 2 };

export const worstVerdict = (verdicts: Verdict[]): Verdict =>
  verdicts.reduce<Verdict>(
    (worst, verdict) =>
      VERDICT_RANK[verdict] > VERDICT_RANK[worst] ? verdict : worst,
    'pass'
  );
