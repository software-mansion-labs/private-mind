import type { PageLink } from '../types';

export interface AgentPage {
  url: string;
  title: string;
  text: string;
  links: PageLink[];
  via: 'fetch' | 'api' | 'render';
}

export interface PageLoader {
  load: (url: string, signal?: AbortSignal) => Promise<AgentPage>;
}

export interface NumberedChoice {
  url: string;
  text: string;
}
