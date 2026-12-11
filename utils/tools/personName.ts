import { foldForMatching } from '../queryTerms';
import { devanagariToLatin } from './devanagariToLatin';

const MIN_PREFIX_CHARS = 3;
const FAMILY_NAMES: string[][] = [
  [
    'mom',
    'mum',
    'mother',
    'mommy',
    'mama',
    'mamy',
    'mamie',
    'mamo',
    'mamusia',
    'mutter',
    'mamá',
    'माँ',
    'मम्मी',
    'माता',
  ],
  [
    'dad',
    'father',
    'daddy',
    'tata',
    'taty',
    'tacie',
    'tato',
    'tatus',
    'vater',
    'papá',
    'papa',
    'पापा',
    'पिता',
  ],
];

export const familyWordsFor = (query: string): Set<string> | undefined => {
  const folded = foldForMatching(query).trim();
  const group = FAMILY_NAMES.find((words) =>
    words.some((word) => foldForMatching(word) === folded)
  );
  return group ? new Set(group.map(foldForMatching)) : undefined;
};

const nameKey = (text: string): string =>
  foldForMatching(devanagariToLatin(text));

const queryKey = (query: string): string =>
  familyWordsFor(query) ? foldForMatching(query) : nameKey(query);

export const nameMatchesQuery = (query: string) => {
  const wanted = queryKey(query).split(/\s+/).filter(Boolean);
  return (name: string): boolean => {
    const words = nameKey(name).split(/\s+/);
    return wanted.every((term) =>
      words.some(
        (word) =>
          word.startsWith(term) ||
          (term.length > MIN_PREFIX_CHARS &&
            word.startsWith(term.slice(0, MIN_PREFIX_CHARS)))
      )
    );
  };
};

const LEADING_PREPOSITIONS = new Set([
  'do',
  'dla',
  'od',
  'z',
  'ze',
  'to',
  'for',
  'with',
]);
const TRAILING_POSTPOSITIONS = new Set(['को', 'से', 'के']);

export const contactQueryOf = (text: string): string => {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const start = LEADING_PREPOSITIONS.has(foldForMatching(words[0] ?? ''))
    ? 1
    : 0;
  const end = TRAILING_POSTPOSITIONS.has(words.at(-1) ?? '')
    ? words.length - 1
    : words.length;
  const name = words.slice(start, end).join(' ');
  return name || text.trim();
};
