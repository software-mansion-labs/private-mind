import { assertPublicHttpUrl } from '../security/outboundFetch';
import { articleFromHtml } from '../url/extractArticle';
import { embeddedOpeningHours } from './embeddedHours';
import { formatVerifiedProduct } from '../webResultsToContext';
import type { AgentPage, PageLoader } from './agentPage';
import { loadGithubPage, type FetchText } from './githubPages';

export type RenderPage = (
  url: string,
  signal?: AbortSignal
) => Promise<AgentPage | null>;

export interface PageLoaderDeps {
  fetchText: FetchText;
  render?: RenderPage;
}

const THIN_PAGE_CHARS = 600;
const NEEDS_SCRIPT =
  /enable javascript|requires javascript|javascript is (?:disabled|required)|you need to enable javascript/i;

const SIGN_IN_WALL =
  /^(?:sign in|log in|login|sign-in|zaloguj(?: się)?|anmelden|einloggen)\b|\bsign in to\b/i;
const SIGN_IN_WALL_LOOKAHEAD_CHARS = 300;

const looksLikeSignInWall = (page: AgentPage): boolean =>
  SIGN_IN_WALL.test(page.title ?? '') ||
  SIGN_IN_WALL.test(page.text.slice(0, SIGN_IN_WALL_LOOKAHEAD_CHARS).trim());

const looksUnrendered = (page: AgentPage): boolean =>
  page.text.length < THIN_PAGE_CHARS ||
  NEEDS_SCRIPT.test(page.text.slice(0, 2000)) ||
  looksLikeSignInWall(page);

const fetchedPage = async (
  url: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<AgentPage> => {
  const html = await fetchText(url, 'text/html', signal);
  const article = articleFromHtml(html, url);
  const hours = embeddedOpeningHours(html);
  return {
    url,
    title: article.title,
    text: `${formatVerifiedProduct(article.product)}${hours ? `${hours}\n` : ''}${article.text}`,
    links: article.links ?? [],
    via: 'fetch',
  };
};

const renderedOr = async (
  fallback: AgentPage | null,
  url: string,
  render: RenderPage | undefined,
  signal?: AbortSignal
): Promise<AgentPage | null> => {
  if (!render) return fallback;
  const rendered = await render(url, signal).catch(() => null);
  if (!rendered) return fallback;
  const getsPastSignIn =
    !!fallback &&
    looksLikeSignInWall(fallback) &&
    !looksLikeSignInWall(rendered);
  return !fallback ||
    getsPastSignIn ||
    rendered.text.length > fallback.text.length
    ? rendered
    : fallback;
};

export const createPageLoader = ({
  fetchText,
  render,
}: PageLoaderDeps): PageLoader => ({
  load: async (url, signal) => {
    assertPublicHttpUrl(url);
    const github = loadGithubPage(url, fetchText, signal);
    if (github) {
      const fromApi = await github.catch(() => null);
      if (fromApi) return fromApi;
    }
    let fetchError: unknown = null;
    const fetched = await fetchedPage(url, fetchText, signal).catch((error) => {
      fetchError = error;
      return null;
    });
    if (fetched && !looksUnrendered(fetched)) return fetched;
    const best = await renderedOr(fetched, url, render, signal);
    if (best) {
      return looksLikeSignInWall(best) ? { ...best, needsSignIn: true } : best;
    }
    throw fetchError ?? new Error(`Could not load ${url}`);
  },
});
