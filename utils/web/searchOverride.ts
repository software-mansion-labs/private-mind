import type { WebSearchProvider } from './types';

let activeOverride: WebSearchProvider | null = null;

export const setWebSearchOverride = (
  provider: WebSearchProvider | null
): void => {
  activeOverride = provider;
};

export const webSearchOverride = (): WebSearchProvider | null => activeOverride;
