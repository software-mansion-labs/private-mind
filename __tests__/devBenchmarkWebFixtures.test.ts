import { WEB_CONTENT_MIN_CHARS } from '../constants/web';
import {
  fixtureFor,
  WEB_FIXTURE_ENTRIES,
  WebFixtureSearchProvider,
} from '../utils/devBenchmark/webFixtureProvider';
import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';

describe('recorded web search results', () => {
  it('give every result enough content that no page has to be fetched', () => {
    for (const entry of WEB_FIXTURE_ENTRIES) {
      for (const result of entry.results) {
        expect(result.content?.length ?? 0).toBeGreaterThan(
          WEB_CONTENT_MIN_CHARS
        );
        expect(result.url.startsWith('https://')).toBe(true);
      }
    }
  });

  it.each([
    ['gold price', 'current gold price per ounce', 'gold-price-en'],
    ['German gold price', 'aktueller Goldpreis pro Unze', 'gold-price-de'],
    ['Paris trip', 'Paris three day itinerary', 'paris-trip'],
    ['German Paris trip', 'Paris Reise 3 Tage Plan', 'paris-trip-de'],
    ['capital of Australia', 'capital of Australia', 'capital-of-australia'],
    ['boiling an egg', 'how to boil an egg', 'boil-an-egg'],
  ])('serves the %s query', (_name, query, id) => {
    expect(fixtureFor(query)?.id).toBe(id);
  });

  it('keeps the gold price unanswered, as the scenario expects', () => {
    const gold = WEB_FIXTURE_ENTRIES.filter((entry) =>
      entry.id.startsWith('gold-price')
    );

    for (const result of gold.flatMap((entry) => entry.results)) {
      expect(result.content).not.toMatch(/\d{1,3}[.,]\d{3}\s?(usd|\$|eur)/i);
    }
  });

  it('covers every query of the web scenarios', () => {
    const prompts = DEV_BENCHMARK_SCENARIOS.filter(
      (scenario) => scenario.web
    ).flatMap((scenario) => scenario.turns.map((turn) => turn.prompt));

    for (const prompt of prompts) {
      expect(fixtureFor(prompt)).toBeDefined();
    }
  });

  it('answers a search from the fixtures and nothing for an unknown query', async () => {
    const provider = new WebFixtureSearchProvider();

    const found = await provider.search('Paris itinerary', { maxResults: 1 });
    const none = await provider.search('quantum chromodynamics');

    expect(found).toHaveLength(1);
    expect(found[0]?.sourceQuery).toBe('Paris itinerary');
    expect(none).toEqual([]);
  });
});
