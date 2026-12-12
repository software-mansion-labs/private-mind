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
