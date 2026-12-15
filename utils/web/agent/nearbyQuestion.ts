const NEARBY_CUE = new RegExp(
  [
    '\\bnear\\s+(?:me|here|us)\\b',
    '\\bnearby\\b',
    '\\b(?:nearest|closest)\\b',
    '\\baround\\s+here\\b',
    'w\\s+pobliżu',
    'najbliższ\\p{L}*',
    'blisko\\s+mnie',
    'niedaleko\\s+mnie',
    'in\\s+(?:der|meiner)\\s+nähe',
    '\\bnächstgelegen\\p{L}*',
    'cerca\\s+de\\s+(?:mí|aquí)',
    'más\\s+cercan\\p{L}*',
    'près\\s+de\\s+(?:moi|chez\\s+moi|ici)',
    'le\\s+plus\\s+proche',
    'मेरे\\s+(?:पास|नज़दीक|नजदीक)',
    'आस[\\s-]?पास',
    'میرے\\s+(?:قریب|پاس)',
    'قریب\\s+ترین',
  ].join('|'),
  'iu'
);

export const asksAboutSomethingNearby = (question: string): boolean =>
  NEARBY_CUE.test(question);

const PLACE_AFTER_PREPOSITION =
  /(?:^|[\s,(])(?:in|at|near|around|by|w|we|na|koło|obok|przy|im|am|bei|vom|von|nahe|en|à|a|cerca\s+de|près\s+de|dans)\s+(?:(?:the|der|dem|den|la|le|el|les)\s+)?\p{Lu}/u;
const LATIN_LETTER = /\p{Script=Latin}/u;
const NON_LATIN_LETTER = /[^\P{L}\p{Script=Latin}]/u;

const writtenInLatinScript = (text: string): boolean =>
  LATIN_LETTER.test(text) && !NON_LATIN_LETTER.test(text);

const namesAPlace = (text: string): boolean =>
  PLACE_AFTER_PREPOSITION.test(
    text.replace(new RegExp(NEARBY_CUE, 'giu'), ' ')
  );

export const placeIsUnknown = (
  question: string,
  earlierUserMessages: string[] = []
): boolean =>
  asksAboutSomethingNearby(question) &&
  writtenInLatinScript(question) &&
  ![question, ...earlierUserMessages].some(namesAPlace);
