import { extractQueryTerms, foldForMatching } from '../queryTerms';
import { hostname } from './hostname';
import type { PageLink, WebSearchResult } from './types';

export type LinkIntent = 'menu' | 'prices' | 'hours' | 'tickets';

const words = (alternatives: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{N}])`, 'iu');

const QUESTION_INTENTS: readonly [LinkIntent, RegExp][] = [
  [
    'menu',
    words(
      'menu|menus|menü|speisekarte|karta dań|karcie dań|kartę dań|jadłospis\\p{L}*|carta|dania|dań|dishes|dish|मेन्यू|मेनू|मैन्यू|مینو|مینیو'
    ),
  ],
  [
    'prices',
    words(
      'cen[aęyie]|cennik\\p{L}*|kosztuj\\p{L}*|koszt\\p{L}*|price|prices|pricing|cost|costs|how much|preis\\p{L}*|kostet|kosten|tarif\\p{L}*|कीमत|दाम|मूल्य|क़ीमत|قیمت'
    ),
  ],
  [
    'hours',
    words(
      'godzin\\p{L}*|otwar\\p{L}*|czynne|open|opening|opens|hours|öffnungszeit\\p{L}*|geöffnet|offen|खुल\\p{L}*|समय|اوقات'
    ),
  ],
  [
    'tickets',
    words(
      'bilet\\p{L}*|ticket\\p{L}*|wstęp\\p{L}*|eintritt\\p{L}*|admission|टिकट|ٹکٹ'
    ),
  ],
];

const LINK_WORDS: Record<LinkIntent, RegExp> = {
  menu: words(
    'menu|menus|menü|speisekarte|karta|karta dań|jadłospis|carta|la carte|à la carte|dishes|dania|मेन्यू|मेनू|مینو|مینیو'
  ),
  prices: words(
    'cennik|pricing|price list|preisliste|tarife|abonament\\p{L}*|subscriptions?'
  ),
  hours: words(
    'godziny|otwarcia|hours|opening|informacje praktyczne|plan your visit|öffnungszeiten|खुलने का समय|اوقات'
  ),
  tickets: words(
    'bilety|bilet|tickets?|eintritt\\p{L}*|admission|cennik|tarife|टिकट|ٹکٹ'
  ),
};

const GENERIC_LINK_WORDS = words(
  'food|drinks?|plans?|visit|premium|lunch|dinner|prices?|ceny|cena|preise|besuch\\p{L}*|odwiedź|anfahrt|zwiedzanie|कीमत|कीमतें|दाम|قیمت|قیمتیں'
);

const LANGUAGE_CODES = new Set(
  'en de nl fr es it pl pt cs sk hu ro ru uk tr sv da no nb fi hi ur ja zh ko ar el bg hr sl sr lt lv et he fa th vi id'.split(
    ' '
  )
);
const LANGUAGE_QUERY_KEYS = /^(?:lang|language|locale|hl)$/i;
const LOCALE_SEGMENT = /^([a-z]{2})(?:[-_][a-z]{2,4})?$/i;
const MEDIA_URL =
  /\.(?:jpe?g|png|gif|webp|svg|avif|bmp|ico|tiff?|mp4|webm|mov|avi|mkv|mp3|wav|ogg|m4a|zip|gz|rar|apk)(?:$|[?#])/i;

const isLanguageSegment = (segment: string): boolean => {
  const match = segment.match(LOCALE_SEGMENT);
  return !!match && LANGUAGE_CODES.has(match[1]!.toLowerCase());
};

const withoutLanguageVariant = (url: string): string => {
  const match = url.match(/^(https?:\/\/[^/?#]+)([^?#]*)(?:\?([^#]*))?/i);
  if (!match) return url;
  const [, origin, path = '', query = ''] = match;
  const segments = path
    .split('/')
    .filter((segment) => !isLanguageSegment(segment));
  const kept = query
    .split('&')
    .filter((pair) => pair && !LANGUAGE_QUERY_KEYS.test(pair.split('=')[0]!));
  const normalizedPath = segments.join('/').replace(/\/+$/, '');
  const normalizedQuery = kept.length ? `?${kept.join('&')}` : '';
  return `${origin!.toLowerCase()}${normalizedPath}${normalizedQuery}`;
};

const DEAD_END_HOSTS =
  /(?:^|\.)(?:facebook|instagram|twitter|x|tiktok|youtube|linkedin|pinterest|whatsapp|apple|google|play\.google|tripadvisor\.[a-z.]+|yelp)\.[a-z.]+$/i;
const DEAD_END_TEXT = words(
  'log ?in|sign ?in|sign ?up|register|zaloguj\\p{L}*|konto|account|koszyk|cart|basket|warenkorb|privacy|prywatności|cookies?|regulamin|terms|impressum|datenschutz|newsletter|kariera|careers|jobs'
);
const PDF_URL = /\.pdf(?:$|[?#])/i;

const MIN_SHARED_TERMS = 2;
const MIN_ENTITY_TERMS = 1;
const SAME_HOST_SCORE = 2;
const INTENT_SCORE = 3;
const PDF_BONUS = 1;
const SHARED_TERM_SCORE = 1;
const SHARED_TERM_SCORE_CAP = 3;

export const linkIntentsOf = (question: string): LinkIntent[] =>
  QUESTION_INTENTS.filter(([, pattern]) => pattern.test(question)).map(
    ([intent]) => intent
  );

const pathWords = (url: string): string => {
  try {
    return decodeURIComponent(url.replace(/^https?:\/\/[^/]+/i, '')).replace(
      /[/_\-.?=&+]+/g,
      ' '
    );
  } catch {
    return url.replace(/[/_\-.?=&+%]+/g, ' ');
  }
};

const matchesIntent = (text: string, intents: LinkIntent[]): boolean =>
  intents.some((intent) => LINK_WORDS[intent].test(text));

export const pageIsAlreadyOnIntent = (
  page: Pick<WebSearchResult, 'url' | 'title'>,
  intents: LinkIntent[]
): boolean =>
  intents.length > 0 &&
  matchesIntent(`${page.title} ${pathWords(page.url)}`, intents);

interface ScoredLink {
  link: PageLink;
  from: WebSearchResult;
  score: number;
}

const termsOf = (texts: string[]): string[] => [
  ...new Set(
    texts.flatMap((text) => [...extractQueryTerms(foldForMatching(text))])
  ),
];

const sharedTerms = (folded: string, terms: string[]): number =>
  terms.filter((term) => folded.includes(term)).length;

const isIntentWord = (term: string): boolean =>
  GENERIC_LINK_WORDS.test(term) ||
  QUESTION_INTENTS.some(([, pattern]) => pattern.test(term)) ||
  Object.values(LINK_WORDS).some((pattern) => pattern.test(term));

const entityTermsOf = (terms: string[]): string[] =>
  terms.filter((term) => !isIntentWord(term));

const scoreLink = (
  link: PageLink,
  from: WebSearchResult,
  intents: LinkIntent[],
  terms: string[],
  entityTerms: string[]
): number => {
  const linkHost = hostname(link.url);
  if (DEAD_END_HOSTS.test(linkHost) || DEAD_END_TEXT.test(link.text)) return 0;
  if (MEDIA_URL.test(link.url)) return 0;
  const described = `${link.text} ${pathWords(link.url)}`;
  const folded = foldForMatching(described);
  const foldedWithHost = foldForMatching(`${described} ${linkHost}`);
  if (sharedTerms(foldedWithHost, entityTerms) < MIN_ENTITY_TERMS) return 0;
  const onIntent = matchesIntent(described, intents);
  const isPdf = PDF_URL.test(link.url);
  const sameHost = linkHost === hostname(from.url);
  if (!sameHost && !(onIntent && (isPdf || intents.includes('menu')))) return 0;
  const shared = sharedTerms(folded, terms);
  if (!onIntent && shared < MIN_SHARED_TERMS) return 0;
  return (
    (sameHost ? SAME_HOST_SCORE : 0) +
    (onIntent ? INTENT_SCORE : 0) +
    (onIntent && isPdf ? PDF_BONUS : 0) +
    Math.min(shared, SHARED_TERM_SCORE_CAP) * SHARED_TERM_SCORE
  );
};

export interface LinkToOpen {
  url: string;
  text: string;
  from: string;
}

export const linksWorthOpening = ({
  question,
  queries,
  pages,
  intents,
  skip,
  max,
}: {
  question: string;
  queries: string[];
  pages: WebSearchResult[];
  intents: LinkIntent[];
  skip: ReadonlySet<string>;
  max: number;
}): LinkToOpen[] => {
  const terms = termsOf([question, ...queries]);
  const entityTerms = entityTermsOf(terms);
  const scored: ScoredLink[] = [];
  pages.forEach((from) => {
    for (const link of from.links ?? []) {
      if (skip.has(link.url)) continue;
      const score = scoreLink(link, from, intents, terms, entityTerms);
      if (score > 0) scored.push({ link, from, score });
    }
  });
  const chosen: LinkToOpen[] = [];
  const taken = new Set<string>();
  const seenPages = new Set(
    [...skip, ...pages.map((page) => page.url)].map(withoutLanguageVariant)
  );
  for (const { link, from } of scored.sort((a, b) => b.score - a.score)) {
    if (chosen.length >= max) break;
    if (taken.has(link.url)) continue;
    const pageKey = withoutLanguageVariant(link.url);
    if (seenPages.has(pageKey)) continue;
    taken.add(link.url);
    seenPages.add(pageKey);
    chosen.push({ url: link.url, text: link.text, from: from.url });
  }
  return chosen;
};
