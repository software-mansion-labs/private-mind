const ANSWER_MARKER =
  /(?:^|\n)[ \t]*(?:\*\*)?(?:(?:so|thus|therefore|zatem|więc|also),?\s+)?(?:the\s+)?(?:final\s+)?(?:answer|odpowiedź|antwort|उत्तर)(?:\*\*)?\s*:(?:\*\*)?[ \t]*/giu;
const PLAN_LEAK =
  /(?:^|\s)(?:(?:so|thus|therefore|now),?\s+)?I (?:will|should|need to|must) (?:answer|reply|respond|write)\b[^.\n]*(?:in \p{L}+)?\s*:/iu;
const MIN_ANSWER_CHARS = 20;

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

export const answerAfterNarration = (text: string): string =>
  afterLastMarker(text) ?? beforePlanLeak(text);
