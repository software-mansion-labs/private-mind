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
    'menu|menus|menü|speisekarte|karta|karta dań|jadłospis|carta|la carte|à la carte|food|drinks|dishes|dania|lunch|dinner|मेन्यू|मेनू|مینو|مینیو'
  ),
  prices: words(
    'cennik|ceny|cena|pricing|prices|price list|plans|preise|preisliste|tarife|abonament\\p{L}*|subscriptions?|premium|कीमत|कीमतें|दाम|قیمت|قیمتیں'
  ),
  hours: words(
    'godziny|otwarcia|hours|opening|odwiedź|zwiedzanie|informacje praktyczne|plan your visit|visit|öffnungszeiten|besuch\\p{L}*|anfahrt|खुलने का समय|समय|اوقات'
  ),
  tickets: words(
    'bilety|bilet|tickets?|eintritt\\p{L}*|admission|cennik|ceny|prices|tarife|टिकट|ٹکٹ'
  ),
};

const DEAD_END_HOSTS =
  /(?:^|\.)(?:facebook|instagram|twitter|x|tiktok|youtube|linkedin|pinterest|whatsapp|apple|google|play\.google|tripadvisor\.[a-z.]+|yelp)\.[a-z.]+$/i;
const DEAD_END_TEXT = words(
  'log ?in|sign ?in|sign ?up|register|zaloguj\\p{L}*|konto|account|koszyk|cart|basket|warenkorb|privacy|prywatności|cookies?|regulamin|terms|impressum|datenschutz|newsletter|kariera|careers|jobs'
);
const PDF_URL = /\.pdf(?:$|[?#])/i;

const MIN_SHARED_TERMS = 2;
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

const scoreLink = (
  link: PageLink,
  from: WebSearchResult,
  intents: LinkIntent[],
  terms: string[]
): number => {
  const linkHost = hostname(link.url);
  if (DEAD_END_HOSTS.test(linkHost) || DEAD_END_TEXT.test(link.text)) return 0;
  const described = `${link.text} ${pathWords(link.url)}`;
  const onIntent = matchesIntent(described, intents);
  const isPdf = PDF_URL.test(link.url);
  if (linkHost !== hostname(from.url) && !(onIntent && isPdf)) {
    return onIntent && intents.includes('menu') ? INTENT_SCORE : 0;
  }
  const shared = sharedTerms(foldForMatching(described), terms);
  if (!onIntent && shared < MIN_SHARED_TERMS) return 0;
  return (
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
  const scored: ScoredLink[] = [];
  pages.forEach((from) => {
    for (const link of from.links ?? []) {
      if (skip.has(link.url)) continue;
      const score = scoreLink(link, from, intents, terms);
      if (score > 0) scored.push({ link, from, score });
    }
  });
  const chosen: LinkToOpen[] = [];
  const taken = new Set<string>();
  for (const { link, from } of scored.sort((a, b) => b.score - a.score)) {
    if (chosen.length >= max) break;
    if (taken.has(link.url)) continue;
    taken.add(link.url);
    chosen.push({ url: link.url, text: link.text, from: from.url });
  }
  return chosen;
};
