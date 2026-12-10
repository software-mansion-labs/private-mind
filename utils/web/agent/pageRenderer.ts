import { isHttpUrl, isPrivateHost } from '../security/outboundFetch';
import { sanitizeUntrustedText } from '../security/untrustedContent';
import { hostname } from '../hostname';
import type { PageLink } from '../types';
import type { AgentPage } from './agentPage';
import { RENDERED_LINKS_MAX, RENDERED_TEXT_MAX_CHARS } from './pageExtractorJs';

export const PAGE_RENDER_TIMEOUT_MS = 20_000;
const LINK_TEXT_MAX_CHARS = 120;

export interface PageRenderHost {
  navigate: (url: string, nonce: number) => void;
  reset: () => void;
}

interface Pending {
  nonce: number;
  resolve: (page: AgentPage | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const isAllowedRenderNavigation = (url: string): boolean =>
  isHttpUrl(url) && !isPrivateHost(hostname(url));

const linksFrom = (value: unknown): PageLink[] =>
  (Array.isArray(value) ? value : [])
    .slice(0, RENDERED_LINKS_MAX)
    .filter(
      (link): link is { url: string; text: string } =>
        isRecord(link) &&
        typeof link.url === 'string' &&
        typeof link.text === 'string' &&
        isAllowedRenderNavigation(link.url)
    )
    .map((link) => ({
      url: link.url,
      text: sanitizeUntrustedText(link.text).slice(0, LINK_TEXT_MAX_CHARS),
    }));

export const parseRenderedPage = (
  raw: string,
  nonce: number
): AgentPage | null => {
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !isRecord(message) ||
    message.type !== 'page-render' ||
    message.nonce !== nonce ||
    typeof message.url !== 'string' ||
    typeof message.text !== 'string'
  ) {
    return null;
  }
  return {
    url: message.url,
    title: sanitizeUntrustedText(
      typeof message.title === 'string' ? message.title : hostname(message.url)
    ),
    text: sanitizeUntrustedText(message.text.slice(0, RENDERED_TEXT_MAX_CHARS)),
    links: linksFrom(message.links),
    via: 'render',
  };
};

export class WebViewPageRenderer {
  private host: PageRenderHost | null = null;
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextNonce = 1;

  attachHost(host: PageRenderHost): void {
    this.host = host;
  }

  detachHost(): void {
    this.host = null;
    this.settle(null);
  }

  get available(): boolean {
    return this.host !== null;
  }

  handleMessage(raw: string): void {
    if (!this.pending) return;
    const page = parseRenderedPage(raw, this.pending.nonce);
    if (page) this.settle(page);
  }

  render(url: string, signal?: AbortSignal): Promise<AgentPage | null> {
    const run = this.queue.then(() => this.renderNow(url, signal));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private renderNow(
    url: string,
    signal?: AbortSignal
  ): Promise<AgentPage | null> {
    if (!this.host || signal?.aborted || !isAllowedRenderNavigation(url)) {
      return Promise.resolve(null);
    }
    const host = this.host;
    const nonce = this.nextNonce++;
    return new Promise<AgentPage | null>((resolve) => {
      const onAbort = () => this.settle(null);
      signal?.addEventListener('abort', onAbort, { once: true });
      this.pending = {
        nonce,
        resolve: (page) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(page);
        },
        timer: setTimeout(() => this.settle(null), PAGE_RENDER_TIMEOUT_MS),
      };
      host.navigate(url, nonce);
    });
  }

  private settle(page: AgentPage | null): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    clearTimeout(pending.timer);
    this.host?.reset();
    pending.resolve(page);
  }
}

export const webViewPageRenderer = new WebViewPageRenderer();
