import { hostname } from '../hostname';
import { selectRelevantContent } from '../webResultsToContext';
import type { PageLink } from '../types';
import type { AgentPage, NumberedChoice } from './agentPage';
import { goalTermsOf, rankLinks } from './linkRanking';
import { foldForMatching } from '../../queryTerms';

export interface ObservationBudget {
  contentChars: number;
  links: number;
}

export interface Observation {
  text: string;
  choices: NumberedChoice[];
}

const LINK_TEXT_MAX_CHARS = 80;
const FIND_CONTEXT_CHARS = 220;
const FIND_MAX_PASSAGES = 4;

const shortPath = (url: string, pageUrl: string): string => {
  const host = hostname(url);
  const path = url.replace(/^https?:\/\/[^/]+/i, '') || '/';
  return host === hostname(pageUrl) ? path : `${host}${path}`;
};

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export const numberedLinks = (
  links: PageLink[],
  pageUrl: string,
  firstNumber = 1
): string =>
  links
    .map(
      (link, index) =>
        `[${firstNumber + index}] ${clip(link.text, LINK_TEXT_MAX_CHARS)} — ${clip(shortPath(link.url, pageUrl), LINK_TEXT_MAX_CHARS)}`
    )
    .join('\n');

export const describePage = (
  page: AgentPage,
  goal: string,
  budget: ObservationBudget
): Observation => {
  const content = selectRelevantContent(page.text, goal, budget.contentChars);
  const choices = rankLinks(page.links, goal, page.url, budget.links);
  const sections = [
    `Page: ${page.title}`,
    `URL: ${page.url}`,
    content || '(no readable text on this page)',
  ];
  if (choices.length > 0) {
    sections.push(
      `Links on this page (call open_page with a number to follow one):\n${numberedLinks(choices, page.url)}`
    );
  }
  return { text: sections.join('\n\n'), choices };
};

const passageAround = (text: string, at: number, length: number): string => {
  const start = Math.max(0, at - FIND_CONTEXT_CHARS);
  const end = Math.min(text.length, at + length + FIND_CONTEXT_CHARS);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
};

export const findInPage = (
  page: AgentPage,
  phrase: string,
  links: number
): Observation => {
  const folded = foldForMatching(page.text);
  const wanted = foldForMatching(phrase.trim());
  const terms = wanted ? [wanted, ...goalTermsOf(phrase)] : [];
  const passages: string[] = [];
  let lastEnd = -1;
  for (const term of terms) {
    let from = 0;
    while (passages.length < FIND_MAX_PASSAGES) {
      const at = folded.indexOf(term, from);
      if (at === -1) break;
      if (at > lastEnd) {
        passages.push(passageAround(page.text, at, term.length));
        lastEnd = at + term.length + FIND_CONTEXT_CHARS;
      }
      from = at + term.length;
    }
    if (passages.length > 0) break;
  }
  const choices = rankLinks(
    page.links.filter((link) =>
      terms.some((term) => foldForMatching(link.text).includes(term))
    ),
    phrase,
    page.url,
    links
  );
  const sections = [
    passages.length > 0
      ? `Found "${phrase}" on ${page.url}:\n${passages.join('\n---\n')}`
      : `"${phrase}" does not appear on ${page.url}.`,
  ];
  if (choices.length > 0) {
    sections.push(
      `Matching links (call open_page with a number):\n${numberedLinks(choices, page.url)}`
    );
  }
  return { text: sections.join('\n\n'), choices };
};
