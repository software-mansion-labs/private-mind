import type { ChatTool } from '../../tools/chatTools';
import { stringArgument } from '../../tools/toolArguments';
import { hostname } from '../hostname';
import type { WebSearchResult } from '../types';
import type { AgentPage, NumberedChoice, PageLoader } from './agentPage';
import {
  describePage,
  findInPage,
  type ObservationBudget,
} from './pageObservation';

export interface BrowsingDeps {
  goal: string;
  search: (query: string, signal?: AbortSignal) => Promise<WebSearchResult[]>;
  siteSearch?: (
    query: string,
    signal?: AbortSignal
  ) => Promise<WebSearchResult[]>;
  loader: PageLoader;
  budget?: ObservationBudget;
  searchResults?: number;
  onPageRead?: (page: AgentPage) => void;
}

export const DEFAULT_OBSERVATION_BUDGET: ObservationBudget = {
  contentChars: 2200,
  links: 10,
};
const SEARCH_RESULTS_SHOWN = 6;
const SNIPPET_MAX_CHARS = 200;
const PAGE_RESULT_MAX_CHARS = 4000;
const SEARCH_RESULT_MAX_CHARS = 2000;
const BARE_DOMAIN = /^[\w-]+(?:\.[\w-]+)+(?:[/?#].*)?$/;
const CHOICE_NUMBER = /^\s*\[?#?(\d{1,3})\]?\s*$/;

interface BrowsingSession {
  choices: NumberedChoice[];
  current: AgentPage | null;
  pages: Map<string, AgentPage>;
  lastQuery: string;
}

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const describeResults = (query: string, results: WebSearchResult[]): string =>
  results.length === 0
    ? `No results for "${query}". Try a different query.`
    : [
        `Results for "${query}" (call open_page with a number to read one):`,
        ...results.map(
          (result, index) =>
            `[${index + 1}] ${result.title} — ${result.url}\n    ${clip(result.snippet.replace(/\s+/g, ' ').trim(), SNIPPET_MAX_CHARS)}`
        ),
      ].join('\n');

const targetUrl = (
  target: string,
  session: BrowsingSession
): string | { error: string } => {
  const numbered = target.match(CHOICE_NUMBER);
  if (numbered) {
    const choice = session.choices[Number(numbered[1]) - 1];
    return choice
      ? choice.url
      : {
          error: `Error: there is no [${numbered[1]}] in the last list. Use a number shown there or a full URL.`,
        };
  }
  const trimmed = target.trim().replace(/^<|>$/g, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (BARE_DOMAIN.test(trimmed)) return `https://${trimmed}`;
  return {
    error: `Error: "${target}" is not a link number or a URL. Use a number from the last list or a full URL.`,
  };
};

const pagePreview = (args: Record<string, unknown>): string | undefined => {
  const target = stringArgument(args, 'target');
  if (!target) return undefined;
  return /^https?:\/\//i.test(target)
    ? `${hostname(target)}${target.replace(/^https?:\/\/[^/]+/i, '')}`
    : target;
};

export const createBrowsingTools = ({
  goal,
  search,
  siteSearch,
  loader,
  budget = DEFAULT_OBSERVATION_BUDGET,
  searchResults = SEARCH_RESULTS_SHOWN,
  onPageRead,
}: BrowsingDeps): ChatTool[] => {
  const session: BrowsingSession = {
    choices: [],
    current: null,
    pages: new Map(),
    lastQuery: '',
  };
  const focus = () => [goal, session.lastQuery].filter(Boolean).join(' ');

  const webSearch: ChatTool = {
    label: 'Searched the web',
    kind: 'info',
    maxResultChars: SEARCH_RESULT_MAX_CHARS,
    schema: {
      name: 'web_search',
      description:
        'Search the web. Returns a numbered list of results with short snippets; open one with open_page.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'search query' } },
        required: ['query'],
      },
    },
    execute: async (args, signal) => {
      const query = stringArgument(args, 'query');
      if (!query) return 'Error: web_search needs a "query" argument.';
      session.lastQuery = query;
      const [site, web] = await Promise.all([
        siteSearch ? siteSearch(query, signal).catch(() => []) : [],
        search(query, signal).catch((error: unknown) =>
          siteSearch ? [] : Promise.reject(error)
        ),
      ]);
      const seen = new Set(site.map((result) => result.url));
      const results = [
        ...site,
        ...web.filter((result) => !seen.has(result.url)),
      ].slice(0, searchResults + site.length);
      session.choices = results.map((result) => ({
        url: result.url,
        text: result.title,
      }));
      return describeResults(query, results);
    },
  };

  const openPage: ChatTool = {
    label: 'Opened a page',
    kind: 'info',
    maxResultChars: PAGE_RESULT_MAX_CHARS,
    preview: pagePreview,
    schema: {
      name: 'open_page',
      description:
        'Open and read a web page. target is a number from the last list of results or links, or a full URL such as https://github.com/owner/repo. Returns the relevant text and numbered links you can open next.',
      parameters: {
        type: 'object',
        properties: {
          target: {
            type: 'string',
            description: 'a number from the last list, or a URL',
          },
        },
        required: ['target'],
      },
    },
    execute: async (args, signal) => {
      const target =
        stringArgument(args, 'target') ?? stringArgument(args, 'url');
      if (!target) return 'Error: open_page needs a "target" argument.';
      const url = targetUrl(target, session);
      if (typeof url !== 'string') return url.error;
      const page = session.pages.get(url) ?? (await loader.load(url, signal));
      session.pages.set(url, page);
      session.current = page;
      onPageRead?.(page);
      const observation = describePage(page, focus(), budget);
      session.choices = observation.choices;
      return observation.text;
    },
  };

  const findOnPage: ChatTool = {
    label: 'Searched the page',
    kind: 'info',
    maxResultChars: PAGE_RESULT_MAX_CHARS,
    schema: {
      name: 'find_in_page',
      description:
        'Look for a word or phrase on the page opened last. Returns the passages around it and matching links.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'word or phrase' } },
        required: ['text'],
      },
    },
    execute: async (args) => {
      const phrase =
        stringArgument(args, 'text') ?? stringArgument(args, 'query');
      if (!phrase) return 'Error: find_in_page needs a "text" argument.';
      if (!session.current)
        return 'Error: no page is open yet. Call open_page first.';
      const observation = findInPage(session.current, phrase, budget.links);
      if (observation.choices.length > 0) session.choices = observation.choices;
      return observation.text;
    },
  };

  return [webSearch, openPage, findOnPage];
};
