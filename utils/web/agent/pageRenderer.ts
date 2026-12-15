import { isHttpUrl, isPrivateHost } from '../security/outboundFetch';
import { sanitizeUntrustedText } from '../security/untrustedContent';
import { hostname } from '../hostname';
import type { PageLink } from '../types';
import type { AgentPage, PageControl } from './agentPage';
import {
  RENDERED_CONTROLS_MAX,
  RENDERED_LINKS_MAX,
  RENDERED_TEXT_MAX_CHARS,
  buildPressJs,
} from './pageExtractorJs';

export const PAGE_RENDER_TIMEOUT_MS = 20_000;
export const RENDERED_PAGE_KEPT_MS = 90_000;
const LINK_TEXT_MAX_CHARS = 120;
const CONTROL_LABEL_MAX_CHARS = 60;

export interface PageRenderHost {
  navigate: (url: string, nonce: number) => void;
  run: (script: string, nonce: number) => void;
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

const controlsFrom = (value: unknown): PageControl[] =>
  (Array.isArray(value) ? value : [])
    .slice(0, RENDERED_CONTROLS_MAX)
    .filter(
      (control): control is PageControl =>
        isRecord(control) &&
        Number.isInteger(control.index) &&
        typeof control.label === 'string'
    )
    .map((control) => ({
      index: control.index,
      label: sanitizeUntrustedText(control.label).slice(
        0,
        CONTROL_LABEL_MAX_CHARS
      ),
    }))
    .filter((control) => control.label.trim().length > 1);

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
    controls: controlsFrom(message.controls),
  };
};

export class WebViewPageRenderer {
  private host: PageRenderHost | null = null;
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextNonce = 1;
  private shownUrl: string | null = null;
  private keptTimer: ReturnType<typeof setTimeout> | null = null;

  attachHost(host: PageRenderHost): void {
    this.host = host;
  }

  detachHost(): void {
    this.settle(null);
    this.host = null;
    this.release();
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
    return this.enqueue(() => this.renderNow(url, signal));
  }

  showing(url: string): boolean {
    return this.shownUrl === url;
  }

  press(
    pageUrl: string,
    index: number,
    signal?: AbortSignal
  ): Promise<AgentPage | null> {
    return this.enqueue(() =>
      this.showing(pageUrl)
        ? this.awaitPage(signal, (host, nonce) =>
            host.run(buildPressJs(index, nonce), nonce)
          )
        : Promise.resolve(null)
    );
  }

  release(): void {
    if (this.keptTimer) clearTimeout(this.keptTimer);
    this.keptTimer = null;
    this.shownUrl = null;
    this.host?.reset();
  }

  private enqueue(
    work: () => Promise<AgentPage | null>
  ): Promise<AgentPage | null> {
    const run = this.queue.then(work);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private renderNow(
    url: string,
    signal?: AbortSignal
  ): Promise<AgentPage | null> {
    if (!isAllowedRenderNavigation(url)) return Promise.resolve(null);
    return this.awaitPage(signal, (host, nonce) => host.navigate(url, nonce));
  }

  private awaitPage(
    signal: AbortSignal | undefined,
    start: (host: PageRenderHost, nonce: number) => void
  ): Promise<AgentPage | null> {
    if (!this.host || signal?.aborted) return Promise.resolve(null);
    const host = this.host;
    const nonce = this.nextNonce++;
    if (this.keptTimer) clearTimeout(this.keptTimer);
    this.keptTimer = null;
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
      start(host, nonce);
    });
  }

  private settle(page: AgentPage | null): void {
    const pending = this.pending;
    if (!pending) return;
    this.pending = null;
    clearTimeout(pending.timer);
    if (page) {
      this.shownUrl = page.url;
      this.keptTimer = setTimeout(() => this.release(), RENDERED_PAGE_KEPT_MS);
    } else {
      this.release();
    }
    pending.resolve(page);
  }
}

export const webViewPageRenderer = new WebViewPageRenderer();
