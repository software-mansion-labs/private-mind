import type { WebSearchResult } from '../utils/web/types';
import type { WebSearchProvider } from '../utils/web/types';
import type { LFMEmbeddings } from '../utils/lfmEmbeddings';

jest.mock('react-native-rag', () => ({
  RecursiveCharacterTextSplitter: jest
    .fn()
    .mockImplementation(({ chunkSize }: { chunkSize: number }) => ({
      splitText: jest.fn(async (text: string) => {
        const chunks: string[] = [];
        for (let i = 0; i < text.length; i += chunkSize) {
          chunks.push(text.slice(i, i + chunkSize));
        }
        return chunks;
      }),
    })),
}));

jest.mock('../utils/web/fastPlan', () => ({
  ...jest.requireActual('../utils/web/fastPlan'),
  fastPlanWebSearch: () => null,
}));

jest.mock('../utils/web/url/extractArticle', () => ({
  ...jest.requireActual('../utils/web/url/extractArticle'),
  extractArticle: jest.fn(),
}));
jest.mock('../utils/web/transientRetrieval', () => {
  const actual = jest.requireActual('../utils/web/transientRetrieval');
  return {
    ...actual,
    retrieveWebPassages: jest.fn(actual.retrieveWebPassages),
  };
});

import { runWebSearch } from '../utils/web/runWebSearch';
import { retrieveWebPassages } from '../utils/web/transientRetrieval';
import type { WebSearchProgressEvent } from '../utils/web/runWebSearch';
import { extractArticle } from '../utils/web/url/extractArticle';
import { clearWebCaches } from '../utils/web/cache/webCache';
import {
  WEB_REFINED_QUERY_MAX_TERMS,
  WEB_SEARCH_MAX_RESULTS,
} from '../constants/web';
import { refinedKeywordQuery } from '../utils/web/answerShape';
import { sourcesPresentInContext } from '../utils/contextUtils';
import { DEFAULT_PROFILE } from '../constants/model-profiles';

const axisOf = (text: string): number[] => {
  const lower = text.toLowerCase();
  const weather = /weather|pogoda|temperature/.test(lower) ? 1 : 0;
  const sport = /football|match|score/.test(lower) ? 1 : 0;
  const filler = weather || sport ? 0.1 : 1;
  return [weather, sport, filler];
};
const fakeEmbeddings = {
  embedQuery: jest.fn(async (t: string) => axisOf(t)),
  embedDocument: jest.fn(async (t: string) => axisOf(t)),
  runWithLoadedModel: jest.fn(<T>(operation: () => Promise<T>) => operation()),
} as unknown as LFMEmbeddings;

class MockProvider implements WebSearchProvider {
  readonly id = 'mock';
  calls: string[] = [];
  constructor(
    private readonly map: Record<string, WebSearchResult[]>,
    private readonly ready = true
  ) {}
  isReady() {
    return this.ready;
  }
  async search(query: string): Promise<WebSearchResult[]> {
    this.calls.push(query);
    return (this.map[query] ?? []).slice(0, WEB_SEARCH_MAX_RESULTS);
  }
}

const weatherPage = (url: string): WebSearchResult => ({
  title: 'Warsaw weather',
  url,
  snippet: 'Warsaw weather today',
  content:
    'Warsaw weather today: 21C, sunny, light wind, temperature high. '.repeat(
      12
    ),
});
const sportPage = (url: string): WebSearchResult => ({
  title: 'Football',
  url,
  snippet: 'Football recap',
  content:
    'Football match score last night in the league recap report. '.repeat(12),
});

const WEATHER_TEXT =
  'Warsaw weather today: 21C, sunny, light wind, temperature high. '.repeat(12);
const SPORT_TEXT =
  'Football match score last night in the league recap report. '.repeat(12);

const PHONE_TEXT =
  'Samsung Galaxy S25 price and specifications, display, battery and camera. '.repeat(
    12
  );

const bareResult = (url: string): WebSearchResult => ({
  title: url,
  url,
  snippet: 'snippet',
});

const noGen = async () => '';

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => (console.warn as jest.Mock).mockRestore());

describe('runWebSearch', () => {
  it('gates out messages the planner marks needs_search=false', async () => {
    const provider = new MockProvider({});
    const out = await runWebSearch({
      query: 'is the sky blue?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": false, "intent": "general knowledge", "kind": "chat", "queries": []}',
      today: '2026-07-20',
    });
    expect(out.context).toEqual([]);
    expect(out.telemetry.skippedReason).toBe('gated');
    expect(provider.calls).toHaveLength(0);
  });

  it('gates small talk before the planner is ever asked', async () => {
    const provider = new MockProvider({});
    const generate = jest.fn(async () => '');
    const out = await runWebSearch({
      query: 'Dzieki, to bardzo pomocne.',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate,
      today: '2026-07-20',
    });
    expect(out.telemetry.skippedReason).toBe('gated');
    expect(generate).not.toHaveBeenCalled();
    expect(provider.calls).toHaveLength(0);
  });

  it('answers a currency conversion from the rate service without asking the planner', async () => {
    const provider = new MockProvider({});
    const generate = jest.fn(async () => '');
    const out = await runWebSearch({
      query: 'How much is 100 USD in EUR?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate,
      today: '2026-07-20',
      resolveQuote: async () => ({
        id: 'currency',
        text: '100 USD = 85.82 EUR',
        sourceUrl: 'https://frankfurter.dev',
        sourceTitle: 'Frankfurter',
        asOf: '2026-07-20',
      }),
    });
    expect(sourcesPresentInContext(out.context[0])).toContain('Frankfurter');
    expect(out.context[0]).toContain('100 USD = 85.82 EUR');
    expect(out.sourceDocuments[0].url).toBe('https://frankfurter.dev');
    expect(out.telemetry.finalLabel).toBe('correct');
    expect(generate).not.toHaveBeenCalled();
    expect(provider.calls).toHaveLength(0);
  });

  it('falls through to the search path when no quote can be resolved', async () => {
    const provider = new MockProvider({});
    const generate = jest.fn(
      async () => '{"needs_search": true, "intent": "weather", "queries": []}'
    );
    await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate,
      today: '2026-07-20',
      resolveQuote: async () => undefined,
    });
    expect(generate).toHaveBeenCalled();
  });

  it('skips when the provider is not ready', async () => {
    const provider = new MockProvider({}, false);
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });
    expect(out.telemetry.skippedReason).toBe('provider-not-ready');
    expect(provider.calls).toHaveLength(0);
  });

  it('never fetches a result written in another script than the question (live-found)', async () => {
    const provider = new MockProvider({
      'warsaw weather': [
        {
          title: 'الطقس في وارسو اليوم ودرجات الحرارة',
          url: 'https://arabic.example/1',
          snippet: 'توقعات الطقس في وارسو لهذا اليوم مع درجات الحرارة',
        },
        weatherPage('https://weather.example/1'),
      ],
    });
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });
    expect(out.sourceDocuments.map((doc) => doc.url)).toEqual([
      'https://weather.example/1',
    ]);
    expect(out.context.join(' ')).not.toContain('وارسو');
  });

  describe('a question with two parts', () => {
    const question =
      'Who won the 2025 Nobel Prizes in Physics and in Chemistry?';
    const searchWith = async (profile?: typeof DEFAULT_PROFILE) => {
      const provider = new MockProvider({});
      await runWebSearch({
        query: question,
        history: [],
        provider,
        embeddings: fakeEmbeddings,
        embeddingModelReady: true,
        generate: noGen,
        today: '2026-07-20',
        ...(profile ? { profile } : {}),
      });
      return provider.calls;
    };

    it('searches each part on its own when the plan has a single query', async () => {
      const calls = await searchWith();
      expect(
        calls.some((call) => /Physics/.test(call) && !/Chemistry/.test(call))
      ).toBe(true);
      expect(
        calls.some((call) => /Chemistry/.test(call) && !/Physics/.test(call))
      ).toBe(true);
      expect(calls.every((call) => call.includes('2025'))).toBe(true);
    });

    it('still searches the planned query next to the parts', async () => {
      const calls = await searchWith();
      expect(
        calls.some((call) => /Physics/.test(call) && /Chemistry/.test(call))
      ).toBe(true);
    });

    it('keeps one search when the profile turns splitting off', async () => {
      const calls = await searchWith({
        ...DEFAULT_PROFILE,
        webSplitQuestionParts: false,
      });
      expect(
        calls.some((call) => /Physics/.test(call) && /Chemistry/.test(call))
      ).toBe(true);
    });
  });

  describe('a question with three parts', () => {
    const question =
      'Who won the 2025 Nobel Prizes in Physics, in Chemistry and in Medicine?';
    const FIELDS = ['Physics', 'Chemistry', 'Medicine'];
    const PAGES_PER_QUERY = 2;

    class PerFieldProvider implements WebSearchProvider {
      readonly id = 'per-field';
      calls: string[] = [];
      isReady() {
        return true;
      }
      async search(query: string): Promise<WebSearchResult[]> {
        this.calls.push(query);
        const named = FIELDS.filter((field) => query.includes(field));
        const host = named.length === 1 ? named[0]!.toLowerCase() : 'combined';
        return Array.from({ length: PAGES_PER_QUERY }, (_, index) => ({
          title: `2025 Nobel Prize ${named.join(' ')} ${index}`,
          url: `https://${host}.example/${index}`,
          snippet: `2025 Nobel Prize in ${named.join(' ')} winners`,
        }));
      }
    }

    const searchWith = async () => {
      const provider = new PerFieldProvider();
      const events: WebSearchProgressEvent[] = [];
      (extractArticle as jest.Mock).mockImplementation(async (url: string) => ({
        url,
        title: url,
        text: `The 2025 Nobel Prize winners announced at ${url}. `.repeat(12),
        siteName: url,
      }));
      await runWebSearch({
        query: question,
        history: [],
        provider,
        embeddings: fakeEmbeddings,
        embeddingModelReady: true,
        generate: noGen,
        onProgress: (event) => events.push(event),
        today: '2026-07-20',
      });
      return { calls: provider.calls, events };
    };

    it('searches each of the three parts on its own next to the planned query', async () => {
      const { calls } = await searchWith();
      for (const field of FIELDS) {
        expect(
          calls.filter((call) =>
            FIELDS.every((other) => call.includes(other) === (other === field))
          )
        ).toHaveLength(1);
      }
      expect(
        calls.filter((call) => FIELDS.every((field) => call.includes(field)))
      ).toHaveLength(1);
    });

    it('reads a page for every part in the first wave so the third is not left to its snippet', async () => {
      const { events } = await searchWith();
      const firstRanking = events.findIndex(
        (event) => event.type === 'ranking'
      );
      const readFirst = events
        .slice(0, firstRanking)
        .filter((event) => event.type === 'fetched')
        .map((event) => event.host);
      for (const field of FIELDS) {
        expect(readFirst).toContain(`${field.toLowerCase()}.example`);
      }
    });
  });

  it('runs one round and reports it on strong retrieval', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      onProgress: (e) => events.push(e),
      today: '2026-07-20',
    });
    expect(out.telemetry.providerCalls).toBe(1);
    expect(out.telemetry.rounds).toHaveLength(1);
    expect(out.context.join('\n')).toContain('weather');
    expect(events.some((e) => e.type === 'searching')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
    expect(events.some((e) => e.type === 'weak')).toBe(false);
  });

  it('logs the plan it is about to run, kind included, so a device session can grade the planner (S8.4)', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => {});
    const provider = new MockProvider({
      'jaka jest dzisiaj pogoda w warszawie': [
        weatherPage('https://weather.example/1'),
      ],
    });
    await runWebSearch({
      query: 'jaka jest dzisiaj pogoda w warszawie',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "current Warsaw weather", "kind": "fact", "queries": ["warsaw weather"]}',
      today: '2026-07-20',
    });
    const logged = (label: string) => {
      const line = log.mock.calls
        .map((call) => String(call[0]))
        .find((entry) => entry.startsWith(`${label} `));
      return line ? JSON.parse(line.slice(label.length + 1)) : undefined;
    };
    expect(logged('Web search plan')).toMatchObject({
      needsSearch: true,
      kind: 'fact',
      queries: ['jaka jest dzisiaj pogoda w warszawie'],
    });
    expect(logged('Web search outcome')).toMatchObject({
      results: 1,
      withContent: 1,
      rounds: [{ results: 1 }],
    });
    log.mockRestore();
  });

  it('searches a plan query the language filter discarded, when the question finds nothing', async () => {
    const specPage: WebSearchResult = {
      title: 'Samsung QE65QN90D specs',
      url: 'https://specs.example/qn90d',
      snippet: 'Samsung QE65QN90D refresh rate 144 Hz',
      content: 'Samsung QE65QN90D refresh rate 144 Hz, 4K, Neo QLED. '.repeat(
        12
      ),
    };
    const provider = new MockProvider({
      'Samsung QE65QN90D refresh rate': [specPage],
    });
    const out = await runWebSearch({
      query: 'jaką częstotliwość odświeżania ma Samsung QE65QN90D?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "TV refresh rate", "kind": "specs", "queries": ["Samsung QE65QN90D refresh rate"]}',
      today: '2026-07-20',
    });
    expect(provider.calls).toEqual([
      'jaką częstotliwość odświeżania ma Samsung QE65QN90D?',
      'Samsung QE65QN90D refresh rate',
      'Samsung QE65QN90D',
    ]);
    expect(out.telemetry.plannedQueries).toContain(
      'Samsung QE65QN90D refresh rate'
    );
    expect(out.sourceDocuments.map((doc) => doc.url)).toEqual([specPage.url]);
  });

  it('retries a zero-result search with the question’s anchors and the expected terms', async () => {
    const specPage: WebSearchResult = {
      title: 'Samsung QE65QN90D — dane techniczne',
      url: 'https://sklep.example/qn90d',
      snippet: 'Samsung QE65QN90D refresh rate 144 Hz',
      content: 'Samsung QE65QN90D refresh rate 144 Hz, 4K. '.repeat(12),
    };
    const provider = new MockProvider({
      'Samsung QE65QN90D refresh rate': [specPage],
    });
    const out = await runWebSearch({
      query: 'What refresh rate does the Samsung QE65QN90D have?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "TV refresh rate", "kind": "specs", "queries": ["What refresh rate does the Samsung QE65QN90D have?"], "expects": ["refresh rate"]}',
      today: '2026-07-20',
    });
    expect(provider.calls).toEqual([
      'What refresh rate does the Samsung QE65QN90D have?',
      'Samsung QE65QN90D refresh rate',
    ]);
    expect(out.sourceDocuments.map((doc) => doc.url)).toEqual([specPage.url]);
  });

  const delay = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));

  it('keeps searching when the planner outlives the deadline', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async (messages) => {
        if (messages[0]?.content.startsWith('You check whether')) return 'YES';
        await delay(40);
        return '{"needs_search": true, "intent": "weather", "kind": "fact", "queries": ["warsaw weather"]}';
      },
      searchTimeoutMs: 10,
      onProgress: (event) => events.push(event),
      today: '2026-07-20',
    });
    expect(out.telemetry.aborted).toBeUndefined();
    expect(events.some((event) => event.type === 'timeout')).toBe(false);
    expect(out.sourceDocuments).toHaveLength(1);
  });

  it('gives up with a timeout when the search itself outlives the deadline', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const slowSearch = provider.search.bind(provider);
    provider.search = async (query: string) => {
      await delay(40);
      return slowSearch(query);
    };
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'jaka jest pogoda w warszawie',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "weather", "kind": "fact", "queries": ["Warsaw weather"]}',
      searchTimeoutMs: 10,
      onProgress: (event) => events.push(event),
      today: '2026-07-20',
    });
    expect(out.telemetry.aborted).toBe('timeout');
    expect(events.some((event) => event.type === 'timeout')).toBe(true);
    expect(provider.calls).toHaveLength(1);
    expect(out.sourceDocuments).toHaveLength(0);
  });

  it('records a stop when the caller aborts after the plan', async () => {
    const controller = new AbortController();
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () => {
        controller.abort();
        return '{"needs_search": true, "intent": "weather", "kind": "fact", "queries": ["warsaw weather"]}';
      },
      signal: controller.signal,
      searchTimeoutMs: 1000,
      onProgress: (event) => events.push(event),
      today: '2026-07-20',
    });
    expect(out.telemetry.aborted).toBe('stopped');
    expect(events.some((event) => event.type === 'timeout')).toBe(false);
    expect(provider.calls).toHaveLength(0);
  });

  it('threads the planned intent into telemetry instead of dropping it', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const out = await runWebSearch({
      query: 'jaka jest dzisiaj pogoda w warszawie',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "current Warsaw weather", "queries": ["warsaw weather"]}',
      today: '2026-07-20',
    });
    expect(out.telemetry.intent).toBe('current Warsaw weather');
  });

  it('ranks the kept results before spending the fetch budget', async () => {
    const filler = Array.from({ length: 4 }, (_, i) => ({
      title: `Gallery ${i}`,
      url: `https://gallery${i}.example/x`,
      snippet: 'photo album',
    }));
    const buried = {
      title: 'Warsaw weather',
      url: 'https://buried.example/x',
      snippet: 'Warsaw weather today temperature',
    };
    const provider = new MockProvider({
      'warsaw weather': [...filler, buried],
    });
    (extractArticle as jest.Mock).mockImplementation(async (url: string) => ({
      url,
      title: url,
      text: url.includes('buried') ? WEATHER_TEXT : SPORT_TEXT,
      siteName: url,
    }));

    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });

    const read = out.sourceDocuments.filter((d) => d.read).map((d) => d.url);
    expect(read).toContain(buried.url);
  });

  it('drops results whose host does not match a site named in the question', async () => {
    const provider = new MockProvider({
      'transfermarkt top scorer for Poland site:transfermarkt.com': [
        {
          title: 'Transfermarkt page',
          url: 'https://www.transfermarkt.com/poland/topscorer',
          snippet: 'Poland top scorer this season on Transfermarkt',
        },
        {
          title: 'Other site',
          url: 'https://espn.com/poland/topscorer',
          snippet: 'Poland top scorer on ESPN',
        },
      ],
    });
    const out = await runWebSearch({
      query: 'check on transfermarkt.com who is the top scorer for Poland',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        '{"needs_search": true, "intent": "poland top scorer", "queries": ["transfermarkt top scorer for Poland"]}',
      today: '2026-07-20',
    });
    expect(out.sourceDocuments).toHaveLength(1);
    expect(out.sourceDocuments[0]!.url).toContain('transfermarkt.com');
  });

  describe('when a page cannot be read', () => {
    const readableExcept = (blocked: (url: string) => Error | null) =>
      (extractArticle as jest.Mock).mockImplementation(async (url: string) => {
        const failure = blocked(url);
        if (failure) throw failure;
        return { url, title: url, text: PHONE_TEXT, siteName: url };
      });

    it('searches the subject again away from the host that blocked the reader', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://shop.example/s25')],
        'Samsung Galaxy S25 -site:shop.example': [
          bareResult('https://samsung.com/s25'),
        ],
      });
      readableExcept((url) =>
        url.includes('shop.example')
          ? new Error('Fetch failed: 403 Forbidden')
          : null
      );
      const events: WebSearchProgressEvent[] = [];

      const out = await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: null,
        embeddingModelReady: false,
        generate: noGen,
        onProgress: (e) => events.push(e),
        today: '2026-07-20',
      });

      expect(provider.calls).toContain('Samsung Galaxy S25 -site:shop.example');
      expect(out.telemetry.recovery[0]).toMatchObject({
        kind: 'primary-source',
      });
      expect(out.telemetry.rounds).toHaveLength(2);
      expect(out.context.join('\n')).toContain('Samsung Galaxy S25 price');
      expect(
        out.sourceDocuments.filter((d) => d.read).map((d) => d.url)
      ).toEqual(['https://samsung.com/s25']);
    });

    it('scores the recovered pages once, together with the first round, from their raw text', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://shop.example/s25')],
        'Samsung Galaxy S25 -site:shop.example': [
          bareResult('https://samsung.com/s25'),
        ],
      });
      readableExcept((url) =>
        url.includes('shop.example')
          ? new Error('Fetch failed: 403 Forbidden')
          : null
      );
      (retrieveWebPassages as jest.Mock).mockClear();

      const out = await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: fakeEmbeddings,
        embeddingModelReady: true,
        generate: noGen,
        today: '2026-07-20',
      });

      expect(out.telemetry.rounds).toHaveLength(2);
      expect(retrieveWebPassages).toHaveBeenCalledTimes(2);
      const mergedCall = (retrieveWebPassages as jest.Mock).mock.calls.at(-1)!;
      const scored = mergedCall[0] as { url: string; content?: string }[];
      expect(scored.map((result) => result.url)).toContain(
        'https://samsung.com/s25'
      );
      expect(
        scored.find((result) => result.url === 'https://samsung.com/s25')
          ?.content
      ).toBe(PHONE_TEXT.trim());
    });

    it('records why the page could not be read, and says so on the way past', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://shop.example/s25')],
      });
      readableExcept(() => new Error('Fetch failed: 403 Forbidden'));
      const events: WebSearchProgressEvent[] = [];

      const out = await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: null,
        embeddingModelReady: false,
        generate: noGen,
        onProgress: (e) => events.push(e),
        today: '2026-07-20',
      });

      expect(out.telemetry.fetchFailures).toEqual([
        {
          url: 'https://shop.example/s25',
          host: 'shop.example',
          reason: 'blocked',
        },
      ]);
      expect(events).toContainEqual(
        expect.objectContaining({ type: 'failed', reason: 'blocked' })
      );
      expect(events.some((e) => e.type === 'recovering')).toBe(true);
    });

    it('retries the same host on another page when only that page was missing', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://shop.example/gone')],
        'site:shop.example Samsung Galaxy S25': [
          bareResult('https://shop.example/s25'),
        ],
      });
      readableExcept((url) =>
        url.includes('/gone') ? new Error('Fetch failed: 404 Not Found') : null
      );

      const out = await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: null,
        embeddingModelReady: false,
        generate: noGen,
        today: '2026-07-20',
      });

      expect(provider.calls).toContain('site:shop.example Samsung Galaxy S25');
      expect(
        out.sourceDocuments.filter((d) => d.read).map((d) => d.url)
      ).toEqual(['https://shop.example/s25']);
    });

    it('does not spend a second fetch on a host that just blocked us', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://shop.example/s25')],
        'Samsung Galaxy S25 -site:shop.example': [
          bareResult('https://shop.example/other'),
          bareResult('https://samsung.com/s25'),
        ],
      });
      readableExcept((url) =>
        url.includes('shop.example')
          ? new Error('Fetch failed: 403 Forbidden')
          : null
      );

      await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: null,
        embeddingModelReady: false,
        generate: noGen,
        today: '2026-07-20',
      });

      const fetched = (extractArticle as jest.Mock).mock.calls.map(
        (call) => call[0]
      );
      expect(fetched).not.toContain('https://shop.example/other');
      expect(fetched).toContain('https://samsung.com/s25');
    });

    it('leaves a healthy search alone — no failures, no extra round', async () => {
      const provider = new MockProvider({
        'Samsung Galaxy S25 price': [bareResult('https://samsung.com/s25')],
      });
      readableExcept(() => null);

      const out = await runWebSearch({
        query: 'Samsung Galaxy S25 price',
        history: [],
        provider,
        embeddings: null,
        embeddingModelReady: false,
        generate: noGen,
        today: '2026-07-20',
      });

      expect(out.telemetry.fetchFailures).toEqual([]);
      expect(out.telemetry.recovery).toEqual([]);
      expect(out.telemetry.rounds).toHaveLength(1);
      expect(provider.calls).toEqual(['Samsung Galaxy S25 price']);
    });
  });

  it('reports the shortfall when retrieval is thin', async () => {
    const provider = new MockProvider({
      'warsaw weather forecast': [sportPage('https://sport.example/1')],
    });
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'warsaw weather forecast',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      onProgress: (e) => events.push(e),
      today: '2026-07-20',
    });
    expect(out.telemetry.providerCalls).toBe(1);
    expect(out.telemetry.rounds).toHaveLength(1);
    expect(events.some((e) => e.type === 'weak')).toBe(true);
  });

  it('drops the same article listed under a second id on the same host', async () => {
    const duplicate = (url: string): WebSearchResult => ({
      title: 'Warsaw weather - hourly forecast',
      url,
      snippet: 'weather temperature',
      content: WEATHER_TEXT,
    });
    const provider = new MockProvider({
      'warsaw weather': [
        duplicate('https://pogoda.example/krakow-306020'),
        duplicate('https://pogoda.example/krakow-306021'),
        weatherPage('https://other.example/1'),
      ],
    });

    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });

    const urls = out.sourceDocuments.map((source) => source.url);
    expect(urls).toContain('https://pogoda.example/krakow-306020');
    expect(urls).not.toContain('https://pogoda.example/krakow-306021');
    expect(urls).toContain('https://other.example/1');
  });

  it('drops a same-host page whose body repeats one already read', async () => {
    const reprint = (url: string, title: string): WebSearchResult => ({
      title,
      url,
      snippet: 'weather temperature',
      content: WEATHER_TEXT,
    });
    const provider = new MockProvider({
      'warsaw weather': [
        reprint('https://pogoda.example/a', 'Warsaw weather today'),
        reprint('https://pogoda.example/b', 'Warsaw forecast'),
        weatherPage('https://other.example/1'),
      ],
    });

    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });

    const urls = out.sourceDocuments.map((source) => source.url);
    expect(urls).toContain('https://pogoda.example/a');
    expect(urls).not.toContain('https://pogoda.example/b');
    expect(urls).toContain('https://other.example/1');
  });

  it('loads the embedding module around transient retrieval', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });

    await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });

    expect(fakeEmbeddings.runWithLoadedModel).toHaveBeenCalled();
  });

  it('evicts the LLM around every embedding step', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const order: string[] = [];
    const calls = { count: 0 };
    const isolateEmbeddings = async <T>(
      operation: () => Promise<T>
    ): Promise<T> => {
      calls.count += 1;
      order.push('offload');
      const result = await operation();
      order.push('restore');
      return result;
    };
    (fakeEmbeddings.runWithLoadedModel as jest.Mock).mockImplementation(
      async (operation: () => Promise<unknown>) => {
        order.push('embed');
        return operation();
      }
    );

    await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      isolateEmbeddings,
      today: '2026-07-20',
    });

    expect(calls.count).toBeGreaterThan(0);
    expect(order).toEqual(['offload', 'embed', 'restore']);
  });

  it('lean path (no embeddings) trusts extracted content and does not correct', async () => {
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: null,
      embeddingModelReady: false,
      generate: noGen,
      today: '2026-07-20',
    });
    expect(out.telemetry.providerCalls).toBe(1);
    expect(out.context.join('\n')).toContain('weather');
  });
});

describe('a subject no fetched page names', () => {
  const illusionsPage = (url: string): WebSearchResult => ({
    title: 'Hours and ticketing - Museum of Illusions Krakow',
    url,
    snippet: 'Opening hours: Monday-Friday 10 AM-7 PM',
    content:
      'Museum of Illusions Krakow opening hours and ticketing. Adults PLN 59. '.repeat(
        8
      ),
  });

  const ask = async (query: string, searchQuery: string) =>
    runWebSearch({
      query,
      history: [],
      provider: new MockProvider({
        [searchQuery]: [
          illusionsPage('https://a.example/1'),
          illusionsPage('https://b.example/2'),
        ],
      }),
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () =>
        `{"needs_search": true, "intent": "opening hours", "queries": ["${searchQuery}"]}`,
      today: '2026-07-20',
    });

  it('reports no results rather than answering about a different subject', async () => {
    const out = await ask(
      'What are the opening hours of the Museum of Imaginary Instruments in Krakow',
      'Museum of Imaginary Instruments Krakow opening hours'
    );

    expect(out.context).toEqual([]);
    expect(out.sourceDocuments).toEqual([]);
    expect(out.telemetry.unnamedSubjects).toEqual(['Imaginary Instruments']);
  });

  it('leaves a question the pages do name alone', async () => {
    const out = await ask(
      'What are the opening hours of the Museum of Illusions in Krakow',
      'Museum of Illusions Krakow opening hours'
    );

    expect(out.context.length).toBeGreaterThan(0);
    expect(out.telemetry.unnamedSubjects).toBeUndefined();
  });
});

describe('runWebSearch — reusing a previous turn', () => {
  const run = (provider: MockProvider, useCache: boolean) =>
    runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: null,
      embeddingModelReady: false,
      generate: noGen,
      today: '2026-07-20',
      useCache,
    });

  beforeEach(() => {
    clearWebCaches();
    (extractArticle as jest.Mock).mockResolvedValue({
      url: 'https://weather.example/1',
      title: 'Warsaw weather',
      text: WEATHER_TEXT,
      siteName: 'weather.example',
    });
  });
  afterEach(() => clearWebCaches());

  it('serves the second identical question without touching the network', async () => {
    const provider = new MockProvider({
      'warsaw weather': [bareResult('https://weather.example/1')],
    });

    const first = await run(provider, true);
    const second = await run(provider, true);

    expect(first.telemetry.providerCalls).toBe(1);
    expect(second.telemetry.providerCalls).toBe(0);
    expect(provider.calls).toHaveLength(1);
    expect(extractArticle).toHaveBeenCalledTimes(1);
    expect(second.context.join('\n')).toContain('weather');
  });

  it('stays off unless the caller asks for it, so the eval harness is unaffected', async () => {
    const provider = new MockProvider({
      'warsaw weather': [bareResult('https://weather.example/1')],
    });

    await run(provider, false);
    await run(provider, false);

    expect(provider.calls).toHaveLength(2);
    expect(extractArticle).toHaveBeenCalledTimes(2);
  });

  it('does not cache a page that gave no text, so a bot wall is retried next time', async () => {
    const provider = new MockProvider({
      'warsaw weather': [bareResult('https://weather.example/1')],
    });
    (extractArticle as jest.Mock).mockResolvedValueOnce({
      url: 'https://weather.example/1',
      title: 'Just a moment...',
      text: '',
      siteName: 'weather.example',
    });

    await run(provider, true);
    const second = await run(provider, true);

    expect(extractArticle).toHaveBeenCalledTimes(2);
    expect(second.context.join('\n')).toContain('weather');
  });

  it('does not cache an empty SERP, which is as likely to be a bot wall', async () => {
    const provider = new MockProvider({ 'warsaw weather': [] });

    await run(provider, true);
    await run(provider, true);

    expect(provider.calls).toHaveLength(2);
  });
});

describe('searching the question itself is a fallback, not a habit', () => {
  const plan =
    '{"needs_search": true, "intent": "weather", "queries": ["pogoda Warszawa prognoza"]}';

  it('leaves the question unsearched when the plan already found enough', async () => {
    const provider = new MockProvider({
      'pogoda Warszawa prognoza': [
        weatherPage('https://a.example/1'),
        weatherPage('https://b.example/2'),
        weatherPage('https://c.example/3'),
      ],
    });
    await runWebSearch({
      query: 'Jaka jest pogoda w Warszawie?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () => plan,
      today: '2026-07-20',
    });
    expect(provider.calls).toEqual(['pogoda Warszawa prognoza']);
  });

  it('searches the question when the plan came back nearly empty', async () => {
    const provider = new MockProvider({
      'pogoda Warszawa prognoza': [weatherPage('https://a.example/1')],
      'Jaka jest pogoda w Warszawie?': [
        weatherPage('https://d.example/4'),
        weatherPage('https://e.example/5'),
      ],
    });
    await runWebSearch({
      query: 'Jaka jest pogoda w Warszawie?',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () => plan,
      today: '2026-07-20',
    });
    expect(provider.calls).toContain('Jaka jest pogoda w Warszawie?');
  });
});

describe('runWebSearch — the deadline and the stop listener are released on every exit', () => {
  const planned =
    '{"needs_search": true, "intent": "weather", "kind": "fact", "queries": ["warsaw weather"]}';

  it('clears the deadline when the search throws after the gate', async () => {
    jest.useFakeTimers();
    try {
      const provider = new MockProvider({
        'warsaw weather': [weatherPage('https://weather.example/1')],
      });
      await expect(
        runWebSearch({
          query: 'warsaw weather',
          history: [],
          provider,
          embeddings: fakeEmbeddings,
          embeddingModelReady: true,
          generate: async () => planned,
          searchTimeoutMs: 5000,
          onProgress: (event) => {
            if (event.type === 'searching') throw new Error('boom');
          },
          today: '2026-07-20',
        })
      ).rejects.toThrow('boom');
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops listening to the caller once it has returned', async () => {
    const controller = new AbortController();
    const provider = new MockProvider({
      'warsaw weather': [weatherPage('https://weather.example/1')],
    });
    const events: WebSearchProgressEvent[] = [];
    const out = await runWebSearch({
      query: 'warsaw weather',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: async () => planned,
      signal: controller.signal,
      searchTimeoutMs: 5000,
      onProgress: (event) => events.push(event),
      today: '2026-07-20',
    });
    expect(out.telemetry.aborted).toBeUndefined();

    controller.abort();

    expect(out.telemetry.aborted).toBeUndefined();
    expect(events.some((event) => event.type === 'timeout')).toBe(false);
  });
});

describe('search region follows the question language', () => {
  class RegionProvider implements WebSearchProvider {
    readonly id = 'region';
    readonly regions: (string | undefined)[] = [];
    isReady() {
      return true;
    }
    async search(
      _query: string,
      options?: { region?: string }
    ): Promise<WebSearchResult[]> {
      this.regions.push(options?.region);
      return [weatherPage('https://pogoda.example/1')];
    }
  }

  beforeEach(() => clearWebCaches());

  it('asks for Polish results when the question is Polish', async () => {
    const provider = new RegionProvider();
    await runWebSearch({
      query: 'jaka jest dzisiaj pogoda w Warszawie',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });
    expect(provider.regions[0]).toBe('pl-pl');
  });

  it('leaves the region open for an English question', async () => {
    const provider = new RegionProvider();
    await runWebSearch({
      query: 'warsaw weather today',
      history: [],
      provider,
      embeddings: fakeEmbeddings,
      embeddingModelReady: true,
      generate: noGen,
      today: '2026-07-20',
    });
    expect(provider.regions[0]).toBeUndefined();
  });
});

describe('runWebSearch — looking for the kind of answer the question asks for', () => {
  const question =
    'In which year did Julia Rucklidge earn a Bachelor of Science from McGill University?';
  const withoutYear =
    'Julia Rucklidge is a professor of psychology who studies nutrition and mental health. '.repeat(
      4
    );
  const withYear =
    'Julia Rucklidge completed a Bachelor of Science at McGill University in 1992. '.repeat(
      4
    );
  const urls = [1, 2, 3, 4].map((n) => `https://site${n}.example/rucklidge`);
  const readerOf = (texts: Record<string, string>) => async (url: string) => ({
    url,
    title: 'Julia Rucklidge',
    text: texts[url] ?? '',
  });

  it('reads past the first two pages on the lean path when none of them holds a year', async () => {
    const fetchArticle = jest.fn(
      readerOf({
        [urls[0]!]: withoutYear,
        [urls[1]!]: withoutYear,
        [urls[2]!]: withYear,
        [urls[3]!]: withoutYear,
      })
    );
    const out = await runWebSearch({
      query: question,
      history: [],
      provider: new MockProvider({
        [question]: urls.map(bareResult),
      }),
      embeddings: null,
      embeddingModelReady: false,
      generate: noGen,
      today: '2026-07-20',
      fetchArticle,
    });

    expect(fetchArticle.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(out.context.join('\n')).toContain('1992');
    expect(out.telemetry.answerShape).toBe('year');
    expect(out.telemetry.answerMissingAfterRound1).toBe(false);
  });

  it('stops after two pages when they already hold the year', async () => {
    const fetchArticle = jest.fn(
      readerOf({
        [urls[0]!]: withYear,
        [urls[1]!]: withoutYear,
        [urls[2]!]: withoutYear,
        [urls[3]!]: withoutYear,
      })
    );
    await runWebSearch({
      query: question,
      history: [],
      provider: new MockProvider({ [question]: urls.map(bareResult) }),
      embeddings: null,
      embeddingModelReady: false,
      generate: noGen,
      today: '2026-07-20',
      fetchArticle,
    });

    expect(fetchArticle).toHaveBeenCalledTimes(2);
  });

  it('searches again with the question’s keywords when no page holds the year', async () => {
    const refined = refinedKeywordQuery(question, WEB_REFINED_QUERY_MAX_TERMS);
    const refinedUrl = 'https://refined.example/rucklidge';
    const provider = new MockProvider({
      [question]: urls.slice(0, 2).map(bareResult),
      [refined]: [bareResult(refinedUrl)],
    });
    const out = await runWebSearch({
      query: question,
      history: [],
      provider,
      embeddings: null,
      embeddingModelReady: false,
      generate: noGen,
      today: '2026-07-20',
      fetchArticle: readerOf({
        [urls[0]!]: withoutYear,
        [urls[1]!]: withoutYear,
        [refinedUrl]: withYear,
      }),
    });

    expect(provider.calls).toEqual([question, refined]);
    expect(out.telemetry.recovery).toEqual([
      { kind: 'refine', query: refined },
    ]);
    expect(out.context.join('\n')).toContain('1992');
  });

  it('adds an English search for a question in another script and keeps its results', async () => {
    const hindi = 'डोरिस सालसेडो को रॉल्फ़ शॉक पुरस्कार पहली बार किस साल मिला?';
    const english = 'Doris Salcedo Rolf Schock Prize year';
    const provider = new MockProvider({
      [hindi]: [
        {
          title: 'डोरिस सालसेडो',
          url: 'https://hi.example/salcedo',
          snippet: 'डोरिस सालसेडो एक कलाकार हैं',
        },
      ],
      [english]: [
        {
          title: 'Doris Salcedo',
          url: 'https://en.example/salcedo',
          snippet: 'Doris Salcedo received the Rolf Schock Prize in 2017.',
        },
      ],
    });
    const out = await runWebSearch({
      query: hindi,
      history: [],
      provider,
      embeddings: null,
      embeddingModelReady: false,
      generate: async (messages) =>
        messages[0]?.content.includes('English web search query')
          ? `${english}\n`
          : '',
      today: '2026-07-20',
      fetchArticle: readerOf({
        'https://en.example/salcedo':
          'Doris Salcedo received the Rolf Schock Prize in Visual Arts in 2017. '.repeat(
            4
          ),
      }),
    });

    expect(provider.calls.slice(0, 2)).toEqual([hindi, english]);
    expect(out.telemetry.englishQuery).toBe(english);
    expect(out.telemetry.answerMissingAfterRound1).toBe(false);
    expect(out.context.join('\n')).toContain('2017');
  });
});

describe('runWebSearch — searching past the first five results when the model finds no answer', () => {
  class DeepProvider implements WebSearchProvider {
    readonly id = 'deep';
    calls: string[] = [];
    constructor(private readonly map: Record<string, WebSearchResult[]>) {}
    isReady() {
      return true;
    }
    async search(query: string, options?: { maxResults?: number }) {
      this.calls.push(query);
      return (this.map[query] ?? []).slice(0, options?.maxResults ?? 5);
    }
  }
  const question = 'Who designed the Spiral Tower of Lindenhof?';
  const urls = Array.from(
    { length: 10 },
    (_, n) => `https://site${n + 1}.example/tower`
  );
  const filler =
    'The Spiral Tower of Lindenhof is a landmark visited by many tourists every summer. '.repeat(
      4
    );
  const answer =
    'The Spiral Tower of Lindenhof was designed by architect Mira Okonkwo. '.repeat(
      4
    );
  const reader = (answerUrl: string) =>
    jest.fn(async (url: string) => ({
      url,
      title: 'Spiral Tower',
      text: url === answerUrl ? answer : filler,
    }));
  const judgeSaying =
    (...verdicts: string[]) =>
    async (messages: { content: string }[]) =>
      messages[0]?.content.startsWith('You check whether')
        ? (verdicts.shift() ?? 'YES')
        : '';
  const run = (
    generate: (messages: { content: string }[]) => Promise<string>,
    fetchArticle: ReturnType<typeof reader>,
    query = question
  ) =>
    runWebSearch({
      query,
      history: [],
      provider: new DeepProvider({ [query]: urls.map(bareResult) }),
      embeddings: null,
      embeddingModelReady: false,
      generate,
      today: '2026-07-20',
      fetchArticle,
    });

  it('reads results six to ten when the model says the first pages do not answer', async () => {
    const fetchArticle = reader(urls[7]!);
    const out = await run(judgeSaying('NO', 'NO', 'YES'), fetchArticle);

    expect(fetchArticle.mock.calls.map(([url]) => url)).toContain(urls[7]);
    expect(out.telemetry.sufficiency).toEqual(['no', 'no', 'yes']);
    expect(out.telemetry.deeperPages).toBeGreaterThan(0);
    expect(out.context.join('\n')).toContain('Mira Okonkwo');
  });

  it('stops at the first pages when the model says they answer', async () => {
    const fetchArticle = reader(urls[0]!);
    const out = await run(judgeSaying('YES'), fetchArticle);

    expect(out.telemetry.sufficiency).toEqual(['yes']);
    expect(out.telemetry.deeperPages).toBeUndefined();
    expect(fetchArticle.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('treats a reply that is neither yes nor no as enough, so it never loops on noise', async () => {
    const fetchArticle = reader(urls[0]!);
    const out = await run(judgeSaying('maybe'), fetchArticle);

    expect(out.telemetry.sufficiency).toEqual(['unclear']);
    expect(out.telemetry.deeperPages).toBeUndefined();
  });

  it('asks the model at most three times and then searches again with keywords', async () => {
    const out = await run(judgeSaying('NO', 'NO', 'NO', 'NO'), reader('none'));

    expect(out.telemetry.sufficiency).toEqual(['no', 'no', 'no']);
    expect(out.telemetry.deeperPages).toBe(6);
    expect(out.telemetry.recovery[0]?.kind).toBe('refine');
  });

  it('does not ask the model when the question asks for a year', async () => {
    const generate = jest.fn(judgeSaying('NO'));
    await run(
      generate,
      reader('none'),
      'In which year was the Spiral Tower of Lindenhof designed?'
    );

    expect(
      generate.mock.calls.some(([messages]) =>
        messages[0]?.content.startsWith('You check whether')
      )
    ).toBe(false);
  });
});

describe('runWebSearch — following a link on a page that does not hold the answer', () => {
  class FollowProvider implements WebSearchProvider {
    readonly id = 'follow';
    constructor(private readonly results: WebSearchResult[]) {}
    isReady() {
      return true;
    }
    async search() {
      return this.results;
    }
  }
  const homeUrl = 'https://verde.example/';
  const menuUrl = 'https://verde.example/menu';
  const homeText =
    'Trattoria Verde is a family restaurant in the old town with a garden terrace and a wine cellar. '.repeat(
      3
    );
  const menuText =
    'Menu: margherita 32 zl, lasagne 41 zl, tiramisu 24 zl, house lemonade 12 zl. '.repeat(
      3
    );
  const towerQuestion = 'Who designed the Spiral Tower of Lindenhof?';
  const towerUrl = 'https://tower.example/visit';
  const historyUrl = 'https://tower.example/spiral-tower-lindenhof-history';
  const towerText =
    'The Spiral Tower of Lindenhof is a landmark visited by many tourists every summer. '.repeat(
      4
    );
  const historyText =
    'The Spiral Tower of Lindenhof was designed by architect Mira Okonkwo. '.repeat(
      4
    );

  const pagesByUrl: Record<string, ExtractedArticleLike> = {
    [homeUrl]: {
      title: 'Trattoria Verde',
      text: homeText,
      links: [
        { url: 'https://verde.example/menu', text: 'Menu' },
        { url: 'https://facebook.com/verde', text: 'Menu on Facebook' },
        { url: 'https://verde.example/login', text: 'Log in' },
      ],
    },
    [menuUrl]: { title: 'Menu', text: menuText },
    [towerUrl]: {
      title: 'Spiral Tower',
      text: towerText,
      links: [
        {
          url: historyUrl,
          text: 'Spiral Tower of Lindenhof design history',
        },
      ],
    },
    [historyUrl]: { title: 'History', text: historyText },
  };
  interface ExtractedArticleLike {
    title: string;
    text: string;
    links?: { url: string; text: string }[];
  }
  const reader = () =>
    jest.fn(async (url: string) => ({
      url,
      ...(pagesByUrl[url] ?? { title: 'Other', text: '' }),
    }));
  const run = (
    query: string,
    results: WebSearchResult[],
    fetchArticle: ReturnType<typeof reader>,
    generate: (messages: { content: string }[]) => Promise<string> = noGen
  ) =>
    runWebSearch({
      query,
      history: [],
      provider: new FollowProvider(results),
      embeddings: null,
      embeddingModelReady: false,
      generate,
      today: '2026-07-20',
      fetchArticle,
    });
  const fetchedUrls = (fetchArticle: ReturnType<typeof reader>) =>
    fetchArticle.mock.calls.map(([url]) => url);

  it('opens the menu link when the question asks for a menu the page does not show', async () => {
    const fetchArticle = reader();
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(homeUrl)],
      fetchArticle
    );

    expect(fetchedUrls(fetchArticle)).toContain(menuUrl);
    expect(fetchedUrls(fetchArticle)).not.toContain(
      'https://facebook.com/verde'
    );
    expect(fetchedUrls(fetchArticle)).not.toContain(
      'https://verde.example/login'
    );
    expect(out.context.join('\n')).toContain('tiramisu');
  });

  it('reports every link it opened with its source, text, outcome and kind', async () => {
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(homeUrl)],
      reader()
    );

    expect(out.telemetry.followed).toEqual([
      { from: homeUrl, url: menuUrl, text: 'Menu', ok: true, kind: 'page' },
    ]);
  });

  it('marks a linked PDF as a pdf and records a link that could not be read', async () => {
    const pdfUrl = 'https://verde.example/menu.pdf';
    const fetchArticle = jest.fn(async (url: string) => {
      if (url === pdfUrl) throw new Error('Fetch failed: 404 Not Found');
      return {
        url,
        title: 'Trattoria Verde',
        text: homeText,
        links: [{ url: pdfUrl, text: 'Menu (PDF)' }],
      };
    });
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(homeUrl)],
      fetchArticle as ReturnType<typeof reader>
    );

    expect(out.telemetry.followed).toEqual([
      {
        from: homeUrl,
        url: pdfUrl,
        text: 'Menu (PDF)',
        ok: false,
        kind: 'pdf',
      },
    ]);
  });

  it('puts the opened page right after the page it was linked from', async () => {
    const otherUrl = 'https://other.example/verde';
    pagesByUrl[otherUrl] = {
      title: 'Verde review',
      text: 'A review of Trattoria Verde and its terrace in the old town of the city. '.repeat(
        3
      ),
    };
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(homeUrl), bareResult(otherUrl)],
      reader()
    );
    delete pagesByUrl[otherUrl];

    const order = out.sourceDocuments.map((doc) => doc.url);
    expect(order.indexOf(menuUrl)).toBe(order.indexOf(homeUrl) + 1);
  });

  it('opens a linked page when the model finds no answer on the first one', async () => {
    const fetchArticle = reader();
    const verdicts = ['NO', 'YES'];
    const out = await run(
      towerQuestion,
      [bareResult(towerUrl)],
      fetchArticle,
      async (messages) =>
        messages[0]?.content.startsWith('You check whether')
          ? (verdicts.shift() ?? 'YES')
          : ''
    );

    expect(fetchedUrls(fetchArticle)).toContain(historyUrl);
    expect(out.telemetry.followed?.[0]).toMatchObject({
      from: towerUrl,
      url: historyUrl,
      ok: true,
    });
    expect(out.context.join('\n')).toContain('Mira Okonkwo');
  });

  it('does not follow anything when the answer is already on the page', async () => {
    const fetchArticle = reader();
    const out = await run(
      towerQuestion,
      [bareResult(towerUrl)],
      fetchArticle,
      async (messages) =>
        messages[0]?.content.startsWith('You check whether') ? 'YES' : ''
    );

    expect(fetchedUrls(fetchArticle)).toEqual([towerUrl]);
    expect(out.telemetry.followed).toBeUndefined();
  });

  it('does not follow a menu link when the page read is already the menu', async () => {
    const fetchArticle = reader();
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(menuUrl)],
      fetchArticle
    );

    expect(fetchedUrls(fetchArticle)).toEqual([menuUrl]);
    expect(out.telemetry.followed).toBeUndefined();
  });

  it('never opens a link it already tried', async () => {
    const fetchArticle = reader();
    const out = await run(
      'What is on the menu at Trattoria Verde?',
      [bareResult(homeUrl), bareResult(menuUrl)],
      fetchArticle
    );

    expect(
      fetchedUrls(fetchArticle).filter((url) => url === menuUrl)
    ).toHaveLength(1);
    expect(out.telemetry.followed).toBeUndefined();
  });
});
