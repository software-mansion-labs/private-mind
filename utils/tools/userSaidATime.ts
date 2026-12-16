const DIGIT = /\p{Nd}/u;
const TIME_WORDS =
  /\b(?:noon|midnight|morning|afternoon|evening|tonight|night|o'clock|am|pm|rano|ranem|rana|południe|popołudniu|wieczorem|wieczór|wieczorze|nocy|północ|morgens|abends|mittags|mañana por la|tarde|noche|mediodía)\b|बजे|सुबह|दोपहर|शाम|रात/iu;

export const userSaidATime = (userWords: string): boolean =>
  DIGIT.test(userWords) || TIME_WORDS.test(userWords);

export const NO_TIME_GIVEN =
  'Error: the user has not said a time yet. Ask the user for it in one short question, without explaining formats, and add nothing until they answer.';
