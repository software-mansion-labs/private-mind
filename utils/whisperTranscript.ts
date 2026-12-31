const SQUARE_BRACKET_NOTE = /\[[^\]]*\]/g;
const LOWERCASE_PARENTHESIS_NOTE = /\((?:[a-z][a-z' -]*)\)/g;
const PARENTHESIS_GROUP = /\(([^()]*)\)/g;
const SPACE_BEFORE_PUNCTUATION = /\s+([,.!?;:])/g;
const RUNS_OF_SPACE = /\s{2,}/g;
const ANY_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

const SOUND_AND_LANGUAGE_NOTES = new Set([
  'applause',
  'aplausos',
  'applaus',
  'oklaski',
  'blank audio',
  'cough',
  'coughs',
  'english',
  'foreign',
  'foreign language',
  'french',
  'german',
  'gelächter',
  'hindi',
  'inaudible',
  'lachen',
  'laughing',
  'laughs',
  'laughter',
  'mumbling',
  'music',
  'musik',
  'muzyka',
  'música',
  'musique',
  'noise',
  'polish',
  'risas',
  'rires',
  'śmiech',
  'sighs',
  'silence',
  'singing',
  'song',
  'spanish',
  'speaking foreign language',
  'speaking in foreign language',
  'static',
  'upbeat music',
  'urdu',
  'संगीत',
]);

const isSoundOrLanguageNote = (inside: string) =>
  SOUND_AND_LANGUAGE_NOTES.has(inside.trim().toLocaleLowerCase());

const withoutSoundNotes = (transcript: string) =>
  transcript.replace(PARENTHESIS_GROUP, (group, inside: string) =>
    isSoundOrLanguageNote(inside) ? ' ' : group
  );

const hasWordsOutsideParentheses = (transcript: string) =>
  ANY_LETTER_OR_DIGIT.test(transcript.replace(PARENTHESIS_GROUP, ' '));

export const withoutNonSpeechNotes = (transcript: string): string => {
  const cleaned = withoutSoundNotes(
    transcript
      .replace(SQUARE_BRACKET_NOTE, ' ')
      .replace(LOWERCASE_PARENTHESIS_NOTE, ' ')
  )
    .replace(RUNS_OF_SPACE, ' ')
    .replace(SPACE_BEFORE_PUNCTUATION, '$1')
    .trim();
  return hasWordsOutsideParentheses(cleaned) ? cleaned : '';
};
