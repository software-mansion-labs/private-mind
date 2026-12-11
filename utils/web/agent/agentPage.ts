import type { PageLink } from '../types';

export interface PageControl {
  index: number;
  label: string;
}

export interface AgentPage {
  url: string;
  title: string;
  text: string;
  links: PageLink[];
  via: 'fetch' | 'api' | 'render';
  needsSignIn?: boolean;
  controls?: PageControl[];
}

export interface PageLoader {
  load: (url: string, signal?: AbortSignal) => Promise<AgentPage>;
}

export interface NumberedChoice {
  url: string;
  text: string;
}
