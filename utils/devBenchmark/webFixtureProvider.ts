import type {
  WebSearchProvider,
  WebSearchProviderOptions,
  WebSearchResult,
} from '../web/types';
import fixtures from './webFixtures.json';

export interface WebFixtureEntry {
  id: string;
  allOf?: string[];
  anyOf?: string[];
  results: WebSearchResult[];
}

export const WEB_FIXTURE_ENTRIES: WebFixtureEntry[] = fixtures.entries;
export const WEB_FIXTURE_VERSION: number = fixtures.version;

const includesAll = (query: string, terms: string[] = []): boolean =>
  terms.every((term) => query.includes(term));

const includesAny = (query: string, terms: string[] | undefined): boolean =>
  !terms || terms.some((term) => query.includes(term));

export const fixtureFor = (
  query: string,
  entries: WebFixtureEntry[] = WEB_FIXTURE_ENTRIES
): WebFixtureEntry | undefined => {
  const lowered = query.toLowerCase();
  return entries.find(
    (entry) =>
      includesAll(lowered, entry.allOf) && includesAny(lowered, entry.anyOf)
  );
};

export class WebFixtureSearchProvider implements WebSearchProvider {
  readonly id = 'fixture';

  constructor(
    private readonly entries: WebFixtureEntry[] = WEB_FIXTURE_ENTRIES
  ) {}

  async search(
    query: string,
    options: WebSearchProviderOptions = {}
  ): Promise<WebSearchResult[]> {
    const entry = fixtureFor(query, this.entries);
    const results = (entry?.results ?? []).map((result) => ({
      ...result,
      sourceQuery: query,
    }));
    return options.maxResults ? results.slice(0, options.maxResults) : results;
  }

  isReady(): boolean {
    return true;
  }
}
