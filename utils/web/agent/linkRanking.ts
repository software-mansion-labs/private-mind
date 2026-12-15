import {
  extractQueryTerms,
  foldForMatching,
  stemPrefix,
} from '../../queryTerms';
import { hostname } from '../hostname';
import type { PageLink } from '../types';

const DEAD_END_TEXT =
  /(?<![\p{L}\p{N}])(?:log ?in|sign ?in|sign ?up|register|cookies?|privacy|terms|impressum|datenschutz|newsletter|careers|jobs|skip to content|appearance settings|reload)(?![\p{L}\p{N}])/iu;
const DEAD_END_URL =
  /\/(?:login|signin|signup|join|session|logout|account|cart|checkout|settings)(?:[/?#]|$)|^mailto:|^tel:|^javascript:/i;
const MEDIA_URL =
  /\.(?:jpe?g|png|gif|webp|svg|avif|ico|mp4|webm|mov|mp3|wav|zip|gz|apk|dmg)(?:$|[?#])/i;

const TEXT_TERM_SCORE = 3;
const PATH_TERM_SCORE = 1;
const SAME_HOST_SCORE = 1;
const COUNT_SUFFIX = /\s+\d[\d,.]*k?$/i;

export const goalTermsOf = (goal: string): string[] => [
  ...new Set(
    [...extractQueryTerms(foldForMatching(goal))].map((term) =>
      stemPrefix(term)
    )
  ),
];

const pathOf = (url: string): string => {
  try {
    return decodeURIComponent(url.replace(/^https?:\/\/[^/]+/i, ''));
  } catch {
    return url.replace(/^https?:\/\/[^/]+/i, '');
  }
};

export const isDeadEndLink = (link: PageLink): boolean =>
  DEAD_END_TEXT.test(link.text) ||
  DEAD_END_URL.test(link.url) ||
  MEDIA_URL.test(link.url);

const occurrences = (folded: string, terms: string[]): number =>
  terms.filter((term) => folded.includes(term)).length;

export const scoreLink = (
  link: PageLink,
  terms: string[],
  pageHost: string
): number => {
  const text = foldForMatching(link.text.replace(COUNT_SUFFIX, ''));
  const path = foldForMatching(pathOf(link.url));
  return (
    occurrences(text, terms) * TEXT_TERM_SCORE +
    occurrences(path, terms) * PATH_TERM_SCORE +
    (hostname(link.url) === pageHost ? SAME_HOST_SCORE : 0)
  );
};

export const rankLinks = (
  links: PageLink[],
  goal: string,
  pageUrl: string,
  max: number
): PageLink[] => {
  const terms = goalTermsOf(goal);
  const pageHost = hostname(pageUrl);
  const seen = new Set<string>();
  return links
    .filter((link) => !isDeadEndLink(link))
    .filter((link) => {
      const key = link.url.replace(/#.*$/, '');
      if (seen.has(key) || key === pageUrl.replace(/#.*$/, '')) return false;
      seen.add(key);
      return true;
    })
    .map((link, index) => ({
      link,
      index,
      score: scoreLink(link, terms, pageHost),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max)
    .map(({ link }) => link);
};
