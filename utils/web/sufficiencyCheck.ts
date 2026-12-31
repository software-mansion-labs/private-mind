import type { QueryRewriteFn } from './buildSearchQuery';

export type SufficiencyVerdict = 'yes' | 'no' | 'unclear';

const SUFFICIENCY_PROMPT =
  'You check whether web notes answer a question. Reply with one word: YES if the notes state the answer, NO if they do not.';
const VERDICT = /\b(yes|no)\b/i;

export const parseSufficiencyVerdict = (raw: string): SufficiencyVerdict => {
  const match = raw.match(VERDICT);
  if (!match) return 'unclear';
  return match[1]!.toLowerCase() === 'yes' ? 'yes' : 'no';
};

export const askWhetherNotesAnswer = async (
  question: string,
  notes: string,
  generate: QueryRewriteFn
): Promise<SufficiencyVerdict> => {
  if (!notes.trim()) return 'no';
  try {
    const raw = await generate(
      [
        { role: 'system', content: SUFFICIENCY_PROMPT },
        { role: 'user', content: `Question: ${question}\n\nNotes:\n${notes}` },
      ],
      { isComplete: (text) => VERDICT.test(text) }
    );
    return parseSufficiencyVerdict(raw);
  } catch {
    return 'unclear';
  }
};
