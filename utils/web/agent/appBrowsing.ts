import {
  URL_FETCH_ACCEPTED_CONTENT_TYPE,
  URL_FETCH_MAX_BYTES,
  URL_FETCH_TIMEOUT_MS,
  URL_FETCH_USER_AGENT,
} from '../../../constants/web';
import { fetchTextWithLimit } from '../security/outboundFetch';
import { webViewScrapeProvider } from '../scrape/webViewScrapeProvider';
import type { ChatTool } from '../../tools/chatTools';
import type { WebSearchResult } from '../types';
import type { AgentPage } from './agentPage';
import {
  createBrowsingTools,
  type BrowsingDeps,
  type BrowsingLimits,
} from './browsingTools';
import { askToSignIn } from './signInPrompt';
import { placeAndSiteResults } from './placePages';
import { githubSiteResults, type FetchText } from './githubPages';
import { createPageLoader, type RenderPage } from './pageLoader';

const fetchText: FetchText = (url, accept, signal) =>
  fetchTextWithLimit(url, {
    timeoutMs: URL_FETCH_TIMEOUT_MS,
    signal,
    headers: { 'User-Agent': URL_FETCH_USER_AGENT, 'Accept': accept },
    maxBytes: URL_FETCH_MAX_BYTES,
    contentTypePattern: URL_FETCH_ACCEPTED_CONTENT_TYPE,
  });

export interface AppBrowsingOptions {
  goal: string;
  readSearch?: (
    query: string,
    signal?: AbortSignal
  ) => Promise<WebSearchResult[]>;
  render?: RenderPage;
  press?: BrowsingDeps['press'];
  onPageRead?: (page: AgentPage) => void;
  limits?: BrowsingLimits;
}

export const createAppBrowsingTools = ({
  goal,
  readSearch,
  render,
  press,
  onPageRead,
  limits,
}: AppBrowsingOptions): ChatTool[] =>
  createBrowsingTools({
    goal,
    search: (query, signal) => webViewScrapeProvider.search(query, { signal }),
    searchWasBlocked: () => webViewScrapeProvider.wasLastSearchBlocked(),
    readSearch,
    factSearch: (query, signal) =>
      placeAndSiteResults(query, fetchText, signal),
    siteSearch: (query, signal) =>
      githubSiteResults(query, fetchText, signal, goal),
    loader: createPageLoader({ fetchText, render }),
    onPageRead,
    askToSignIn,
    press,
    limits,
  });
