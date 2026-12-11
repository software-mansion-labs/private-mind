import { hostname } from '../hostname';
import { isHttpUrl } from '../security/outboundFetch';
import type { WebSearchResult } from '../types';

export const BRAVE_CLOAKED_LINK_PREFIX = 'https://search.brave.com/go/v1/';

const DESTINATION_ANCHOR =
  /<a\b[^>]*\bclass="[^"]*\bdestination\b[^"]*"[^>]*>/i;
const HREF_ATTRIBUTE = /\bhref="([^"]+)"/i;
const BRAVE_HOST = /(^|\.)brave\.com$/i;

export const isCloakedLink = (url: string): boolean =>
  url.startsWith(BRAVE_CLOAKED_LINK_PREFIX);

const decodeAttribute = (value: string): string =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

export const cloakedDestination = (noticeHtml: string): string | null => {
  const anchor = DESTINATION_ANCHOR.exec(noticeHtml)?.[0];
  const href = anchor && HREF_ATTRIBUTE.exec(anchor)?.[1];
  if (!href) return null;
  const url = decodeAttribute(href);
  if (!isHttpUrl(url) || BRAVE_HOST.test(hostname(url))) return null;
  return url;
};

export const uncloakResults = async (
  results: WebSearchResult[],
  fetchNotice: (url: string) => Promise<string>
): Promise<WebSearchResult[]> => {
  const resolved = await Promise.all(
    results.map(async (result) => {
      if (!isCloakedLink(result.url)) return result;
      try {
        const destination = cloakedDestination(await fetchNotice(result.url));
        return destination ? { ...result, url: destination } : null;
      } catch {
        return null;
      }
    })
  );
  const seen = new Set<string>();
  return resolved.filter((result): result is WebSearchResult => {
    if (!result || seen.has(result.url)) return false;
    seen.add(result.url);
    return true;
  });
};
