import {
  createBrowsingTools,
  FULL_BROWSING_LIMITS,
} from '../utils/web/agent/browsingTools';
import {
  asksForCurrentState,
  freshestFirst,
  outdatedPageNote,
  statedAsOfYear,
  withoutPastYears,
  yearsIn,
} from '../utils/web/agent/freshness';
import type { AgentPage } from '../utils/web/agent/agentPage';
import type { WebSearchResult } from '../utils/web/types';

const NOW = () => new Date('2026-12-16T12:00:00Z');

const result = (overrides: Partial<WebSearchResult>): WebSearchResult => ({
  title: 'A page',
  url: 'https://example.com/a',
  snippet: '',
  ...overrides,
});

const OLD_LIST = result({
  title: 'भारतीय टेस्ट कप्तानों की सूची - विकिपीडिया',
  url: 'https://hi.wikipedia.org/wiki/captains',
  snippet: 'वर्तमान में कप्तान रोहित शर्मा हैं।',
});
const NEW_ARTICLE = result({
  title: 'टेस्ट कप्तान (1932-2026): पटौदी से लेकर शुभमन गिल तक',
  url: 'https://example.in/cricket/captains',
  snippet: 'शुभमन गिल भारत के टेस्ट कप्तान हैं।',
});

describe('asksForCurrentState', () => {
  it.each([
    'भारतीय क्रिकेट टीम का वर्तमान टेस्ट कप्तान कौन है?',
    'What is the latest iPhone?',
    'Wer ist aktuell Bundeskanzler?',
    'Kto jest obecnie premierem?',
    'پاکستان کے موجودہ وزیر اعظم کون ہیں؟',
  ])('sees a question about how things stand now: %s', (question) => {
    expect(asksForCurrentState(question)).toBe(true);
  });

  it('leaves a question about the past alone', () => {
    expect(asksForCurrentState('Who won the World Cup in 2018?')).toBe(false);
  });
});

describe('yearsIn', () => {
  it('reads years written in Devanagari and Urdu digits', () => {
    expect(yearsIn('२२ अगस्त २०१६ और ۲۰۲۴')).toEqual([2016, 2024]);
  });

  it('does not take part of a longer number for a year', () => {
    expect(yearsIn('120261 people, 20 264 km')).toEqual([]);
  });
});

describe('freshestFirst', () => {
  it('moves a result that mentions this year ahead of one that does not', () => {
    expect(freshestFirst([OLD_LIST, NEW_ARTICLE], 2026)).toEqual([
      NEW_ARTICLE,
      OLD_LIST,
    ]);
  });

  it('keeps the search order among results of the same freshness', () => {
    const other = result({ url: 'https://example.com/b' });
    expect(freshestFirst([OLD_LIST, other], 2026)).toEqual([OLD_LIST, other]);
  });
});

describe('freshestFirst by year', () => {
  it('puts a result from last year ahead of one that names no recent year', () => {
    const lastYear = result({
      url: 'https://example.com/last-year',
      snippet: 'Sworn in on 24 November 2025',
    });
    expect(freshestFirst([OLD_LIST, lastYear], 2026)).toEqual([
      lastYear,
      OLD_LIST,
    ]);
  });

  it('keeps this year ahead of last year', () => {
    const lastYear = result({
      url: 'https://example.com/last-year',
      snippet: 'in 2025',
    });
    expect(freshestFirst([lastYear, NEW_ARTICLE], 2026)).toEqual([
      NEW_ARTICLE,
      lastYear,
    ]);
  });
});

describe('asksForCurrentState for office holders', () => {
  it.each([
    'भारत के मुख्य न्यायाधीश (CJI) कौन हैं?',
    'Who is the captain of the Indian ODI team?',
    'پاکستان کا وزیراعظم کون ہے؟',
    'Wer ist der Bundeskanzler?',
    'Kto jest prezydentem Francji?',
  ])('treats "%s" as asking who holds the office now', (question) => {
    expect(asksForCurrentState(question)).toBe(true);
  });

  it.each(['Who was the first president of India?', 'Who is Marie Curie?'])(
    'leaves "%s" alone',
    (question) => {
      expect(asksForCurrentState(question)).toBe(false);
    }
  );
});

describe('statedAsOfYear', () => {
  it.each([
    ['२२ अगस्त २०१६ के हिसाब से कप्तान रोहित शर्मा हैं', 2016],
    ['As of September 2026 the newest model is the iPhone 18 Pro', 2026],
    ['Stand: 3. März 2019', 2019],
    ['Stan na 1 stycznia 2021 r.', 2021],
    ['भारत के मुख्य न्यायाधीश की नियुक्ति 12 Nov 2024,40 min read टैग्स', 2024],
    ['Who leads the court now? Published March 3, 2023 by staff', 2023],
    ['मुख्य न्यायाधीश (CJI) क्या होता है 21-Jun-2025 भारत में', 2025],
  ])('reads the year in "%s"', (text, year) => {
    expect(statedAsOfYear(text)).toBe(year);
  });

  it('finds no as-of year on a page that only mentions years in passing', () => {
    expect(statedAsOfYear('He was captain from 2014 to 2022.')).toBeNull();
  });

  it('ignores a date far down the page, where it dates an event and not the page', () => {
    expect(
      statedAsOfYear(
        `${'The court has a long history. '.repeat(10)}On 12 Nov 2019 it ruled.`
      )
    ).toBeNull();
  });
});

describe('outdatedPageNote', () => {
  it('warns about a page that describes the state ten years ago', () => {
    expect(
      outdatedPageNote('२२ अगस्त २०१६ के हिसाब से कप्तान…', 2026)
    ).toContain('as of 2016');
  });

  it('says nothing about a page from last year', () => {
    expect(
      outdatedPageNote('As of March 2025 the rate is 4%', 2026)
    ).toBeNull();
  });
});

describe('withoutPastYears', () => {
  it('drops a past year the question never mentioned', () => {
    expect(
      withoutPastYears(
        'latest iPhone 2023 price',
        'What is the latest iPhone?',
        2026
      )
    ).toBe('latest iPhone price');
  });

  it('keeps a year the user asked about and the current year', () => {
    expect(
      withoutPastYears(
        'inflation 2024 vs 2026',
        'How does current inflation compare with 2024?',
        2026
      )
    ).toBe('inflation 2024 vs 2026');
  });
});

describe('a browsing turn about the current state of things', () => {
  const stalePage: AgentPage = {
    url: OLD_LIST.url,
    title: OLD_LIST.title,
    text: 'वर्तमान में कप्तान रोहित शर्मा हैं। २२ अगस्त २०१६ के हिसाब से आँकड़े।',
    links: [],
    via: 'fetch',
  };

  const browsing = (
    goal: string,
    morePageText = '',
    limits = FULL_BROWSING_LIMITS
  ) => {
    const search = jest.fn(async () => [OLD_LIST, NEW_ARTICLE]);
    const tools = createBrowsingTools({
      goal,
      search,
      loader: {
        load: async () => ({
          ...stalePage,
          text: `${stalePage.text} ${morePageText}`,
        }),
      },
      now: NOW,
      limits,
    });
    const named = (name: string) =>
      tools.find((tool) => tool.schema.name === name)!;
    return {
      search,
      webSearch: named('web_search'),
      openPage: named('open_page'),
    };
  };

  const CURRENT = 'भारतीय क्रिकेट टीम का वर्तमान टेस्ट कप्तान कौन है?';
  const HISTORICAL = 'भारतीय क्रिकेट टीम के टेस्ट कप्तानों की सूची';

  it('lists the result from this year first', async () => {
    const listed = await browsing(CURRENT).webSearch.execute({
      query: CURRENT,
    });
    expect(listed.indexOf('[1] टेस्ट कप्तान (1932-2026)')).toBeGreaterThan(-1);
    expect(listed).toContain('[2] भारतीय टेस्ट कप्तानों की सूची');
  });

  it('keeps the search order for a question that is not about now', async () => {
    const listed = await browsing(HISTORICAL).webSearch.execute({
      query: HISTORICAL,
    });
    expect(listed).toContain('[1] भारतीय टेस्ट कप्तानों की सूची');
  });

  it('opens the page the reordered number points to', async () => {
    const { webSearch, openPage } = browsing(CURRENT);
    await webSearch.execute({ query: CURRENT });
    expect(openPage.preview?.({ target: '1' })).toBe(
      'example.in/cricket/captains'
    );
  });

  it('warns, after the page text, when the opened page describes the state years ago', async () => {
    const { openPage } = browsing(CURRENT);
    const read = await openPage.execute({ target: OLD_LIST.url });
    expect(read).toMatch(
      /Note: this page says it is as of 2016[^\n]*open a different, newer result first\.$/
    );
  });

  it('keeps the warning when the page text fills the whole result', async () => {
    const limits = { ...FULL_BROWSING_LIMITS, pageResultChars: 300 };
    const { openPage } = browsing(
      CURRENT,
      'भारतीय क्रिकेट टीम का वर्तमान टेस्ट कप्तान। '.repeat(200),
      limits
    );
    const read = (await openPage.execute({ target: OLD_LIST.url })) as string;
    expect(read.length).toBeLessThanOrEqual(300);
    expect(read).toMatch(/open a different, newer result first\.$/);
  });

  it('does not warn on the same page for a question about history', async () => {
    const { openPage } = browsing(HISTORICAL);
    const read = await openPage.execute({ target: OLD_LIST.url });
    expect(read).not.toContain('as of 2016');
  });

  it('searches without a past year the model added on a later search', async () => {
    const { search, webSearch } = browsing('What is the latest iPhone?');
    await webSearch.execute({ query: 'What is the latest iPhone?' });
    await webSearch.execute({ query: 'newest iPhone 2023 release' });
    expect(search).toHaveBeenLastCalledWith('newest iPhone release', undefined);
  });
});
