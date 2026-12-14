const ANSWER_MARKER =
  /(?:^|\n)[ \t]*(?:\*\*)?(?:(?:so|thus|therefore|zatem|więc|also),?\s+)?(?:the\s+)?(?:final\s+)?(?:answer|odpowiedź|antwort|उत्तर)(?:\s+in\s+\p{L}+)?(?:\*\*)?\s*:(?:\*\*)?[ \t]*/giu;
const PLAN_LEAK =
  /(?:^|\s)(?:(?:so|thus|therefore|now),?\s+)?I (?:will|should|need to|must) (?:answer|reply|respond|write)\b[^.\n]*(?:in \p{L}+)?\s*:/iu;
const MIN_ANSWER_CHARS = 20;
const RESULT_NUMBER_REFERENCE =
  /[ \t]*\((?:(?:search\s+)?result\s+)?(?:ID|#)\s*\d+\)/giu;

const SOURCE_NARRATION_OPENING =
  /^(?:the\s+)?(?:most\s+relevant\s+|first\s+|top\s+)?(?:search\s+)?(?:result|page|website|site|source)\b[^.\n]{0,80}?\b(?:mentions|says|states|indicates|reports|explains)\s+(?:that\s+)?/iu;

const afterLastMarker = (text: string): string | null => {
  let last: RegExpExecArray | null = null;
  for (const match of text.matchAll(ANSWER_MARKER)) {
    if (match.index! > 0) last = match as RegExpExecArray;
  }
  if (!last) return null;
  const answer = text.slice(last.index! + last[0].length).trim();
  return answer.length >= MIN_ANSWER_CHARS ? answer : null;
};

const beforePlanLeak = (text: string): string => {
  const leak = PLAN_LEAK.exec(text);
  if (!leak) return text;
  const kept = text.slice(0, leak.index).trim();
  return kept.length >= MIN_ANSWER_CHARS ? kept : text;
};

const withoutResultNumbers = (text: string): string =>
  text.replace(RESULT_NUMBER_REFERENCE, '');

const capitalized = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);

const withoutSourceNarrationOpening = (text: string): string => {
  const opening = SOURCE_NARRATION_OPENING.exec(text);
  if (!opening) return text;
  const rest = text.slice(opening[0].length);
  return rest.trim().length >= MIN_ANSWER_CHARS ? capitalized(rest) : text;
};

export const answerAfterNarration = (text: string): string =>
  withoutSourceNarrationOpening(
    withoutResultNumbers(afterLastMarker(text) ?? beforePlanLeak(text))
  );
