import {
  COMPACT_BROWSING_LIMITS,
  OPEN_A_PAGE_FIRST,
  SEARCH_BEFORE_ANSWERING,
  SEARCH_NOW,
  SEARCH_BLOCKED,
  COMPUTE_BEFORE_ANSWERING,
  COMPUTE_NOW,
  CONVERT_TIME_BEFORE_ANSWERING,
  convertTimeForPlace,
  searchInsteadOfAnswering,
  searchQueryFor,
  asksToCompute,
  answeredWithoutReading,
  checkBeforeAnswering,
  createBrowsingTools,
} from '../utils/web/agent/browsingTools';
import {
  clearGithubApiCache,
  githubRouteOf,
  githubSiteResults,
  loadGithubPage,
  mentionedRepo,
} from '../utils/web/agent/githubPages';
import { rankLinks } from '../utils/web/agent/linkRanking';
import { describePage, findInPage } from '../utils/web/agent/pageObservation';
import { createPageLoader } from '../utils/web/agent/pageLoader';
import { parseRenderedPage } from '../utils/web/agent/pageRenderer';
import { buildPressJs } from '../utils/web/agent/pageExtractorJs';
import type { AgentPage } from '../utils/web/agent/agentPage';
import {
  resultsFromWebContext,
  sourcesFromPages,
} from '../utils/web/agent/agentSources';

const page = (overrides: Partial<AgentPage> = {}): AgentPage => ({
  url: 'https://example.com/shop',
  title: 'Shop',
  text: 'Welcome to the shop.',
  links: [],
  via: 'fetch',
  ...overrides,
});

const tool = (tools: ReturnType<typeof createBrowsingTools>, name: string) =>
  tools.find((candidate) => candidate.schema.name === name)!;

describe('rankLinks', () => {
  it('puts links that name the asked thing first and drops sign-in chrome', () => {
    const ranked = rankLinks(
      [
        { url: 'https://github.com/login', text: 'Sign in' },
        { url: 'https://github.com/o/r/actions', text: 'Actions' },
        { url: 'https://github.com/o/r/pulls', text: 'Pull requests 15' },
        { url: 'https://github.com/o/r/issues', text: 'Issues 18' },
      ],
      'How many pull requests are open?',
      'https://github.com/o/r',
      3
    );
    expect(ranked.map((link) => link.text)).toEqual([
      'Pull requests 15',
      'Actions',
      'Issues 18',
    ]);
  });
});

describe('githubRouteOf', () => {
  it.each([
    ['https://github.com/o/r', 'repo'],
    ['https://github.com/o/r/pulls', 'pulls'],
    ['https://github.com/o/r/issues', 'issues'],
    ['https://github.com/o/r/pull/635', 'pull'],
    ['https://github.com/o/r/issues/12', 'issue'],
    ['https://github.com/o/r/releases/latest', 'releases'],
    ['https://github.com/o/r/commits/main', 'commits'],
    ['https://github.com/o/r/blob/main/package.json', 'file'],
    ['https://github.com/o/r/tree/main/utils', 'tree'],
  ])('routes %s to %s', (url, kind) => {
    expect(githubRouteOf(url)?.kind).toBe(kind);
  });

  it('reads closed lists from the search filter', () => {
    expect(
      githubRouteOf('https://github.com/o/r/pulls?q=is%3Apr+is%3Aclosed')
    ).toEqual({ kind: 'pulls', repo: 'o/r', state: 'closed' });
  });

  it('leaves GitHub own pages alone', () => {
    expect(githubRouteOf('https://github.com/features/copilot')).toBeNull();
  });
});

describe('mentionedRepo', () => {
  it('finds owner/repo in a question', () => {
    expect(
      mentionedRepo(
        'How many stars does software-mansion-labs/private-mind have?'
      )
    ).toBe('software-mansion-labs/private-mind');
  });

  it('ignores dates and fractions', () => {
    expect(mentionedRepo('What happened on 12/10 at 3/4 past?')).toBeNull();
  });
});

describe('GitHub pages through the API', () => {
  beforeEach(clearGithubApiCache);

  const api = (routes: Record<string, unknown>) =>
    jest.fn(async (url: string) => {
      const hit = Object.entries(routes).find(([path]) => url.endsWith(path));
      if (!hit) throw new Error(`unexpected ${url}`);
      return typeof hit[1] === 'string' ? hit[1] : JSON.stringify(hit[1]);
    });

  it('gives open pull requests and open issues separately on the repository page', async () => {
    const fetchText = api({
      '/repos/o/r': {
        default_branch: 'main',
        stargazers_count: 418,
        open_issues_count: 33,
      },
      'README.md': '# R\n![22 open pull requests](badge)',
      '/contents?ref=main': [],
      '/commits?per_page=1&sha=main': [],
      [`/search/issues?q=${encodeURIComponent('repo:o/r is:pr is:open')}&per_page=1`]:
        { total_count: 15 },
      [`/search/issues?q=${encodeURIComponent('repo:o/r is:issue is:open')}&per_page=1`]:
        { total_count: 18 },
    });
    const loaded = await loadGithubPage('https://github.com/o/r', fetchText);
    expect(loaded!.text).toContain('open pull requests: 15, open issues: 18');
    expect(loaded!.text).not.toContain('together');
  });

  it('lists few enough releases to show whole, newest marked first', async () => {
    const release = (tag: string, published: string) => ({
      name: `v.${tag}`,
      tag_name: tag,
      published_at: published,
      body: 'x'.repeat(3000),
      html_url: `https://github.com/o/r/releases/tag/${tag}`,
    });
    const fetchText = api({
      '/repos/o/r/releases?per_page=3': [
        release('1.4.3', '2026-12-08T17:19:41Z'),
        release('1.4.2', '2026-12-02T16:26:37Z'),
        release('1.4.1', '2026-11-26T14:16:47Z'),
      ],
    });
    const loaded = await loadGithubPage(
      'https://github.com/o/r/releases',
      fetchText
    );
    expect(loaded!.text).toContain(
      'NEWEST: v.1.4.3 (tag 1.4.3), published 2026-12-08'
    );
    expect(loaded!.text.length).toBeLessThan(2200);
  });

  it('lists open pull requests with numbers, authors and drafts', async () => {
    const fetchText = api({
      '/repos/o/r/pulls?state=open&per_page=25': [
        {
          number: 658,
          title: 'fix(chat): keep scroll',
          user: { login: 'KatPo' },
          created_at: '2026-12-09T10:00:00Z',
          draft: false,
          html_url: 'https://github.com/o/r/pull/658',
          labels: [],
        },
        {
          number: 635,
          title: 'feat(web): follow links',
          user: { login: 'kfaracik' },
          created_at: '2026-12-05T10:00:00Z',
          draft: true,
          html_url: 'https://github.com/o/r/pull/635',
          labels: [{ name: 'web' }],
        },
      ],
    });
    const loaded = await loadGithubPage(
      'https://github.com/o/r/pulls',
      fetchText
    );
    expect(loaded!.text).toContain('2 open pull requests in o/r');
    expect(loaded!.text).toContain('#658 fix(chat): keep scroll · by KatPo');
    expect(loaded!.text).toContain(
      '#635 feat(web): follow links · by kfaracik · opened 2026-12-05 · draft · labels: web'
    );
    expect(loaded!.links[1]).toEqual({
      url: 'https://github.com/o/r/pull/635',
      text: '#635 feat(web): follow links',
    });
  });

  it('falls back to the HTML page when the API refuses', async () => {
    const fetchText = jest.fn(async (url: string) => {
      if (url.startsWith('https://api.github.com')) throw new Error('HTTP 403');
      return `<html><head><title>o/r</title></head><body><main><p>${'Readable repository text. '.repeat(40)}</p></main></body></html>`;
    });
    const loaded = await createPageLoader({ fetchText }).load(
      'https://github.com/o/r/pulls'
    );
    expect(loaded.via).toBe('fetch');
    expect(loaded.text).toContain('Readable repository text.');
  });

  it('offers the repository pages first when the query names a repository', async () => {
    const results = await githubSiteResults(
      'o/r open pull requests',
      jest.fn()
    );
    expect(results.map((result) => result.url).slice(0, 2)).toEqual([
      'https://github.com/o/r',
      'https://github.com/o/r/pulls',
    ]);
  });

  it('picks the repository whose name matches over popular look-alikes and mirrors', async () => {
    const fetchText = api({
      '/search/repositories?q=private%20mind%20software%20mansion&per_page=10':
        {
          items: [
            {
              full_name: 'someone/awesome-ai-apps',
              html_url: 'https://github.com/someone/awesome-ai-apps',
              description: 'Private and on-device AI apps',
              stargazers_count: 25000,
            },
            {
              full_name: 'tester/private-mind-mirror',
              html_url: 'https://github.com/tester/private-mind-mirror',
              description: 'Test mirror of software-mansion-labs/private-mind',
              stargazers_count: 0,
            },
            {
              full_name: 'software-mansion-labs/private-mind',
              html_url: 'https://github.com/software-mansion-labs/private-mind',
              description: 'Your private AI mind.',
              stargazers_count: 418,
            },
          ],
        },
    });
    const results = await githubSiteResults(
      'Private Mind Software Mansion github repo',
      fetchText
    );
    expect(results[0]).toMatchObject({
      url: 'https://github.com/software-mansion-labs/private-mind',
      snippet: 'Your private AI mind.',
    });
  });

  it('offers the releases page first for a question about what is new', async () => {
    const results = await githubSiteResults(
      'Private Mind GitHub',
      jest.fn(),
      undefined,
      'Co nowego jest w najnowszym wydaniu software-mansion-labs/private-mind?'
    );
    expect(results[0]!.url).toBe(
      'https://github.com/software-mansion-labs/private-mind/releases'
    );
  });

  it('uses the repository named in the question when the query drops it', async () => {
    const results = await githubSiteResults(
      'pull request 635 files',
      jest.fn(),
      undefined,
      'Does pull request 635 in software-mansion-labs/private-mind change followLinks.ts?'
    );
    expect(results[0]!.url).toBe(
      'https://github.com/software-mansion-labs/private-mind/pull/635'
    );
  });

  it('lists merged pull requests with the most recently merged first', async () => {
    const fetchText = api({
      [`/search/issues?q=${encodeURIComponent('repo:o/r is:pr is:merged')}&sort=updated&order=desc&per_page=25`]:
        {
          total_count: 2,
          items: [
            {
              number: 650,
              title: 'older merge',
              user: { login: 'a' },
              created_at: '2026-12-01T00:00:00Z',
              html_url: 'https://github.com/o/r/pull/650',
              pull_request: { merged_at: '2026-12-02T00:00:00Z' },
            },
            {
              number: 656,
              title: 'pause downloads',
              user: { login: 'b' },
              created_at: '2026-12-08T00:00:00Z',
              html_url: 'https://github.com/o/r/pull/656',
              pull_request: { merged_at: '2026-12-09T00:00:00Z' },
            },
          ],
        },
    });
    const loaded = await loadGithubPage(
      'https://github.com/o/r/pulls?q=is%3Apr+is%3Amerged',
      fetchText
    );
    expect(loaded!.text).toContain(
      '2 merged pull requests in o/r, most recently merged first'
    );
    expect(loaded!.text.indexOf('#656')).toBeLessThan(
      loaded!.text.indexOf('#650')
    );
    expect(loaded!.text).toContain('merged 2026-12-09');
  });
});

describe('pages behind a sign-in', () => {
  const signInWall = page({
    url: 'https://github.com/settings/profile',
    title: 'Sign in to GitHub · GitHub',
    text: 'Username or email address',
    via: 'render',
    needsSignIn: true,
  });
  const profile = page({
    url: 'https://github.com/settings/profile',
    title: 'Your profile',
    text: 'Public profile. Name: Ada Lovelace',
    via: 'render',
  });

  const browsingWith = (
    loads: AgentPage[],
    askToSignIn: (url: string) => Promise<boolean>
  ) => {
    const load = jest.fn(async () => loads.shift()!);
    const tools = createBrowsingTools({
      goal: 'What is my GitHub name?',
      search: async () => [],
      loader: { load },
      askToSignIn,
    });
    return { load, openPage: tool(tools, 'open_page') };
  };

  it('asks the user to sign in and reads the page again once they have', async () => {
    const askToSignIn = jest.fn(async () => true);
    const { load, openPage } = browsingWith([signInWall, profile], askToSignIn);
    const result = await openPage.execute({
      target: 'https://github.com/settings/profile',
    });
    expect(askToSignIn).toHaveBeenCalledWith(
      'https://github.com/settings/profile',
      undefined
    );
    expect(load).toHaveBeenCalledTimes(2);
    expect(result).toContain('Ada Lovelace');
  });

  it('has the answer ask the user to sign in when they skip, and asks only once', async () => {
    const askToSignIn = jest.fn(async () => false);
    const { openPage } = browsingWith([signInWall], askToSignIn);
    const first = await openPage.execute({
      target: 'https://github.com/settings/profile',
    });
    const again = await openPage.execute({
      target: 'https://github.com/settings/profile',
    });
    expect(first).toContain('asking the user to sign in to github.com');
    expect(again).toBe(first);
    expect(askToSignIn).toHaveBeenCalledTimes(1);
  });

  it('marks a page that is still a sign-in page after rendering', async () => {
    const loaded = await createPageLoader({
      fetchText: async () =>
        `<html><head><title>Log in · Team Forum</title></head><body><main><p>${'Email. Password. '.repeat(60)}</p></main></body></html>`,
      render: async (url) =>
        page({ url, title: 'Log in · Team Forum', text: 'Email. Password.' }),
    }).load('https://forum.example/t/release-plan');
    expect(loaded.needsSignIn).toBe(true);
  });
});

describe('page loader', () => {
  it('renders the page when the fetched HTML is an empty script shell', async () => {
    const render = jest.fn(async (url: string) =>
      page({
        url,
        text: 'Rendered menu: pizza 32 zł. '.repeat(40),
        via: 'render',
      })
    );
    const loaded = await createPageLoader({
      fetchText: async () =>
        '<html><body><div id="root"></div><noscript>You need to enable JavaScript to run this app.</noscript></body></html>',
      render,
    }).load('https://example.com/menu');
    expect(render).toHaveBeenCalledWith('https://example.com/menu', undefined);
    expect(loaded.via).toBe('render');
  });

  it('puts the price a shop declares in its structured data at the top of the page text', async () => {
    const jsonLd = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      'name': 'Air Max 90',
      'offers': { '@type': 'Offer', 'price': '599.99', 'priceCurrency': 'PLN' },
    });
    const loaded = await createPageLoader({
      fetchText: async () =>
        `<html><head><title>Air Max 90</title><script type="application/ld+json">${jsonLd}</script></head><body><main><p>${'Opis produktu. '.repeat(60)}</p></main></body></html>`,
    }).load('https://shop.example/air-max-90');
    expect(loaded.text.split('\n')[0]).toContain('599.99');
  });

  it('reads a page behind a sign-in wall through the signed-in browser session', async () => {
    const render = jest.fn(async (url: string) =>
      page({
        url,
        title: 'Team notes',
        text: 'Team notes: the release ships on Friday.',
        via: 'render',
      })
    );
    const loaded = await createPageLoader({
      fetchText: async () =>
        `<html><head><title>Log in · Team Forum</title></head><body><main><p>${'Username or email address. Password. '.repeat(30)}</p></main></body></html>`,
      render,
    }).load('https://forum.example/t/release-plan');
    expect(loaded.via).toBe('render');
    expect(loaded.text).toContain('ships on Friday');
  });

  it('refuses private network addresses', async () => {
    await expect(
      createPageLoader({ fetchText: jest.fn() }).load(
        'http://192.168.1.1/admin'
      )
    ).rejects.toThrow();
  });
});

describe('page observation', () => {
  it('shows the passage that answers the goal and numbers the links', () => {
    const observation = describePage(
      page({
        text: `${'Intro about the shop. '.repeat(60)}Opening hours: Monday to Friday 9–18.${' Footer text.'.repeat(60)}`,
        links: [
          { url: 'https://example.com/contact', text: 'Contact' },
          { url: 'https://example.com/hours', text: 'Opening hours' },
        ],
      }),
      'opening hours',
      { contentChars: 300, links: 5 }
    );
    expect(observation.text).toContain('Opening hours: Monday to Friday 9–18.');
    expect(observation.text).toContain('[1] Opening hours — /hours');
    expect(observation.choices[0]!.url).toBe('https://example.com/hours');
  });

  it('finds a phrase further down the page', () => {
    const found = findInPage(
      page({ text: `${'filler '.repeat(500)}The license is MIT.` }),
      'license',
      5
    );
    expect(found.text).toContain('The license is MIT.');
  });

  it('says so when the phrase is missing', () => {
    expect(findInPage(page(), 'refund', 5).text).toContain(
      '"refund" does not appear'
    );
  });
});

describe('browsing tools', () => {
  const loaderFor = (pages: Record<string, AgentPage>) => ({
    load: jest.fn(async (url: string) => {
      const found = pages[url];
      if (!found) throw new Error(`no page ${url}`);
      return found;
    }),
  });

  it('opens a search result by its number, then a link on that page by its number', async () => {
    const loader = loaderFor({
      'https://a.example/': page({
        url: 'https://a.example/',
        title: 'A',
        links: [{ url: 'https://a.example/menu', text: 'Menu' }],
      }),
      'https://a.example/menu': page({
        url: 'https://a.example/menu',
        title: 'Menu',
        text: 'Margherita 32 zł',
      }),
    });
    const tools = createBrowsingTools({
      goal: 'What is on the menu?',
      search: async () => [
        { title: 'A', url: 'https://a.example/', snippet: 'Restaurant A' },
      ],
      loader,
    });
    expect(
      await tool(tools, 'web_search').execute({ query: 'restaurant A' })
    ).toContain('[1] A — https://a.example/');
    expect(await tool(tools, 'open_page').execute({ target: '1' })).toContain(
      '[1] Menu — /menu'
    );
    expect(await tool(tools, 'open_page').execute({ target: '[1]' })).toContain(
      'Margherita 32 zł'
    );
  });

  it('reads the menu page a restaurant page links to when the question is about the menu', async () => {
    const loader = loaderFor({
      'https://dishoom.example/': page({
        url: 'https://dishoom.example/',
        title: 'Dishoom',
        text: 'Bombay cafés in London. Book a table.',
        links: [
          { url: 'https://dishoom.example/careers', text: 'Careers' },
          { url: 'https://dishoom.example/menu', text: 'Menu' },
        ],
      }),
      'https://dishoom.example/menu': page({
        url: 'https://dishoom.example/menu',
        title: 'All Day Menu',
        text: 'Chicken Ruby 14.50\nHouse Black Daal 8.90',
      }),
    });
    const read: string[] = [];
    const tools = createBrowsingTools({
      goal: 'What is on the menu at Dishoom Covent Garden?',
      search: async () => [],
      loader,
      onPageRead: (opened) => read.push(opened.url),
    });
    const result = await tool(tools, 'open_page').execute({
      target: 'https://dishoom.example/',
    });
    expect(result).toContain('This page links to "Menu", which was opened too');
    expect(result).toContain('Chicken Ruby 14.50');
    expect(read).toEqual([
      'https://dishoom.example/',
      'https://dishoom.example/menu',
    ]);
  });

  it('does not follow a link elsewhere or one that only shares a word with the question', async () => {
    const loader = loaderFor({
      'https://bank.example/': page({
        url: 'https://bank.example/',
        title: 'Bank',
        links: [
          { url: 'https://bank.example/share-price', text: 'SBI Share Price' },
          { url: 'https://other.example/prices', text: 'Price list' },
        ],
      }),
    });
    const tools = createBrowsingTools({
      goal: 'How much is Spotify Premium in India?',
      search: async () => [],
      loader,
    });
    const result = await tool(tools, 'open_page').execute({
      target: 'https://bank.example/',
    });
    expect(result).not.toContain('which was opened too');
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('searches the page for the first words of a pasted passage', async () => {
    const tools = createBrowsingTools({
      goal: 'license',
      search: async () => [],
      loader: loaderFor({
        'https://a.example/': page({
          url: 'https://a.example/',
          text: 'Intro. The license is MIT. Footer.',
        }),
      }),
    });
    await tool(tools, 'open_page').execute({ target: 'https://a.example/' });
    const found = await tool(tools, 'find_in_page').execute({
      text: 'The license is MIT and here the model pasted the whole paragraph it had already seen above',
    });
    expect(found).toContain('The license is MIT.');
  });

  it('opens a bare domain and explains a number that is not on the list', async () => {
    const loader = loaderFor({
      'https://github.com/o/r': page({
        url: 'https://github.com/o/r',
        title: 'o/r',
      }),
    });
    const tools = createBrowsingTools({
      goal: 'repo',
      search: async () => [],
      loader,
    });
    expect(
      await tool(tools, 'open_page').execute({ target: 'github.com/o/r' })
    ).toContain('Page: o/r');
    expect(await tool(tools, 'open_page').execute({ target: '7' })).toMatch(
      /^Error: there is no list yet/
    );
  });

  it('tells the model a blocked site cannot be read and does not try it twice', async () => {
    const loader = {
      load: jest.fn(async () => {
        throw new Error('HTTP 403 for https://shop.example/p');
      }),
    };
    const tools = createBrowsingTools({
      goal: 'price',
      search: async () => [
        { title: 'Shop', url: 'https://shop.example/p', snippet: '' },
      ],
      loader,
    });
    await tool(tools, 'web_search').execute({ query: 'price' });
    const first = await tool(tools, 'open_page').execute({ target: '1>' });
    const second = await tool(tools, 'open_page').execute({
      target: 'https://shop.example/p',
    });
    expect(first).toBe(
      'Error: shop.example cannot be read (the site refuses automated reading). Do not open it again; open a different result or link instead.'
    );
    expect(second).toBe(first);
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('tells the model a blocked search found nothing to answer from, and lets it search again', async () => {
    let blocked = true;
    const search = jest.fn(async () =>
      blocked
        ? []
        : [{ title: 'Champion', url: 'https://f1.example/2026', snippet: '' }]
    );
    const tools = createBrowsingTools({
      goal: 'Who won the 2026 drivers championship?',
      search,
      searchWasBlocked: () => blocked,
      loader: loaderFor({}),
    });

    expect(
      await tool(tools, 'web_search').execute({ query: 'F1 champion 2026' })
    ).toBe(SEARCH_BLOCKED);

    blocked = false;
    expect(
      await tool(tools, 'web_search').execute({ query: 'F1 champion 2026' })
    ).toContain('[1] Champion');
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('still reports an honest empty search as no results', async () => {
    const tools = createBrowsingTools({
      goal: 'qzxv',
      search: async () => [],
      searchWasBlocked: () => false,
      loader: loaderFor({}),
    });

    expect(
      await tool(tools, 'web_search').execute({ query: 'qzxv' })
    ).toContain('No results for "qzxv"');
  });

  it('does not search again for the same words in a different order', async () => {
    const search = jest.fn(async () => [
      { title: 'Menu', url: 'https://dishoom.example/menu', snippet: '' },
    ]);
    const tools = createBrowsingTools({
      goal: 'menu',
      search,
      loader: loaderFor({}),
    });
    await tool(tools, 'web_search').execute({
      query: 'Dishoom Covent Garden menu',
    });
    const again = await tool(tools, 'web_search').execute({
      query: 'menu Dishoom covent garden',
    });
    expect(search).toHaveBeenCalledTimes(1);
    expect(again).toContain('same words as an earlier one');
    expect(again).toContain('[1] Menu — https://dishoom.example/menu');
  });

  it('answers from the site alone when the site knows the subject, without third-party pages', async () => {
    const search = jest.fn(async () => [
      {
        title: 'Repo tracker',
        url: 'https://tracker.example/o/r',
        snippet: '22 open PRs',
      },
    ]);
    const tools = createBrowsingTools({
      goal: 'open PRs in o/r',
      search,
      siteSearch: async () => [
        {
          title: 'Pull requests · o/r',
          url: 'https://github.com/o/r/pulls',
          snippet: '',
        },
      ],
      loader: loaderFor({}),
    });
    const listed = await tool(tools, 'web_search').execute({
      query: 'o/r open pull requests',
    });
    expect(search).not.toHaveBeenCalled();
    expect(listed).not.toContain('tracker.example');
  });

  it('keeps the site results when the web search engine fails', async () => {
    const tools = createBrowsingTools({
      goal: 'o/r',
      search: async () => {
        throw new Error('HTTP 429');
      },
      siteSearch: async () => [
        {
          title: 'o/r — GitHub repository',
          url: 'https://github.com/o/r',
          snippet: '',
        },
      ],
      loader: loaderFor({}),
    });
    expect(await tool(tools, 'web_search').execute({ query: 'o/r' })).toContain(
      '[1] o/r — GitHub repository — https://github.com/o/r'
    );
  });
});

describe('parseRenderedPage', () => {
  it('accepts only the message carrying its own nonce and drops unsafe links', () => {
    const raw = JSON.stringify({
      type: 'page-render',
      nonce: 4,
      url: 'https://spa.example/',
      title: 'SPA',
      text: 'Rendered text',
      links: [
        { url: 'https://spa.example/a', text: 'A' },
        { url: 'http://127.0.0.1/admin', text: 'Local' },
        { url: 'javascript:alert(1)', text: 'Script' },
      ],
    });
    expect(parseRenderedPage(raw, 5)).toBeNull();
    expect(parseRenderedPage(raw, 4)).toMatchObject({
      text: 'Rendered text',
      links: [{ url: 'https://spa.example/a', text: 'A' }],
      via: 'render',
    });
  });
});

describe('agent sources', () => {
  it('pairs each pipeline excerpt with its source and drops the block labels', () => {
    expect(
      resultsFromWebContext(
        [
          '\n --- Source 1: Tickets --- \n Adults €22. \n --- End of Source 1 ---',
        ],
        [
          { kind: 'web', name: 'Tickets', url: 'https://museum.example/t' },
          { kind: 'web', name: 'Unread', url: 'https://other.example/' },
        ]
      )
    ).toEqual([
      {
        title: 'Tickets',
        url: 'https://museum.example/t',
        snippet: '',
        content: 'Adults €22.',
      },
      {
        title: 'Unread',
        url: 'https://other.example/',
        snippet: '',
        content: '',
      },
    ]);
  });

  it('cites the pages read, latest first, once each', () => {
    const sources = sourcesFromPages([
      page({ url: 'https://a.example/', title: 'A' }),
      page({ url: 'https://b.example/', title: 'B' }),
      page({ url: 'https://a.example/', title: 'A' }),
    ]);
    expect(sources.map((source) => [source.ordinal, source.url])).toEqual([
      [1, 'https://a.example/'],
      [2, 'https://b.example/'],
    ]);
  });
});

describe('answeredWithoutReading', () => {
  it('asks to open a page only when the model searched and read nothing', () => {
    expect(answeredWithoutReading([{ name: 'web_search', status: 'ok' }])).toBe(
      OPEN_A_PAGE_FIRST
    );
    expect(
      answeredWithoutReading([
        { name: 'web_search', status: 'ok' },
        { name: 'open_page', status: 'ok' },
      ])
    ).toBeNull();
    expect(
      answeredWithoutReading([{ name: 'calculate', status: 'ok' }])
    ).toBeNull();
  });
});

describe('checkBeforeAnswering', () => {
  it('asks to search first when the model answers a question from memory', () => {
    expect(checkBeforeAnswering('How tall is the Zugspitze?')([])).toBe(
      SEARCH_BEFORE_ANSWERING
    );
  });
  it('lets the model ask where the user is before searching nearby', () => {
    expect(checkBeforeAnswering('میرے قریب کون سا ہسپتال ہے؟')([])).toBeNull();
  });
  it('lets a greeting be answered without searching', () => {
    expect(checkBeforeAnswering('hi there')([])).toBeNull();
  });
  it('asks to open a page after a search that read nothing', () => {
    expect(
      checkBeforeAnswering('How tall is the Zugspitze?')([
        { name: 'web_search', status: 'ok' },
      ])
    ).toBe(OPEN_A_PAGE_FIRST);
  });
  it('asks for the arithmetic together with the reading check, once', () => {
    const check = checkBeforeAnswering(
      'Wie viel spare ich im Jahr gegenüber dem alten Preis?'
    );
    const searchedOnly = [{ name: 'web_search', status: 'ok' }];

    expect(check(searchedOnly)).toBe(
      `${OPEN_A_PAGE_FIRST} ${COMPUTE_BEFORE_ANSWERING}`
    );
    expect(check(searchedOnly)).toBeNull();
  });
  it('still gets the arithmetic in when searching and reading both had to be asked for', () => {
    const check = checkBeforeAnswering('Um wie viel Prozent steigt er?');

    const first = check([]);
    const second = check([{ name: 'web_search', status: 'ok' }]);

    expect(`${first} ${second}`).toContain(COMPUTE_BEFORE_ANSWERING);
    expect(second).toBe(OPEN_A_PAGE_FIRST);
  });
  it('asks for the time tool, not a search or the calculator, on a time-zone question', () => {
    const check = checkBeforeAnswering(
      'Która jest teraz godzina w Tokio, jeśli w Warszawie jest 15:00?'
    );

    expect(check([])).toBe(CONVERT_TIME_BEFORE_ANSWERING);
    expect(check([{ name: 'convert_time', status: 'ok' }])).toBeNull();
  });
  it('asks for the time tool on a follow-up the turn marks as a time question', () => {
    const check = checkBeforeAnswering('A w Nowym Jorku?', {
      convertsTime: true,
    });

    expect(check([])).toBe(CONVERT_TIME_BEFORE_ANSWERING);
  });
  it('asks for the city a follow-up names when the call was for the earlier one', () => {
    const check = checkBeforeAnswering('A w Nowym Jorku?', {
      convertsTime: true,
    });
    const earlierCity = [
      {
        name: 'convert_time',
        status: 'ok',
        argument: 'Tokio, Warszawa, 15:00',
      },
    ];

    expect(check(earlierCity)).toBe(convertTimeForPlace('nowym jorku'));
    expect(
      check([
        ...earlierCity,
        {
          name: 'convert_time',
          status: 'ok',
          argument: 'Nowy Jork, Warszawa, 15:00',
        },
      ])
    ).toBeNull();
  });
  it('falls back to the arithmetic check when the time tool is not offered', () => {
    const check = checkBeforeAnswering(
      'If I leave London at 11:00, what local time do I land in New York?',
      { convertsTime: false }
    );

    expect(check([{ name: 'open_page', status: 'ok' }])).toBe(
      COMPUTE_BEFORE_ANSWERING
    );
  });
  it('asks a second, sharper time when the model still answers without searching', () => {
    const check = checkBeforeAnswering('और वनडे टीम का कप्तान कौन है?');

    expect(check([])).toBe(SEARCH_BEFORE_ANSWERING);
    expect(check([])).toBe(SEARCH_NOW);
    expect(check([])).toBeNull();
  });
  it('asks again, more firmly, when the model read the rate and still did not calculate', () => {
    const check = checkBeforeAnswering('How much is that in euros?');

    expect(check([])).toContain(COMPUTE_BEFORE_ANSWERING);
    expect(
      check([
        { name: 'web_search', status: 'ok' },
        { name: 'open_page', status: 'ok' },
      ])
    ).toBe(COMPUTE_NOW);
    expect(
      check([
        { name: 'web_search', status: 'ok' },
        { name: 'open_page', status: 'ok' },
      ])
    ).toBeNull();
  });
  it('does not push for the arithmetic again before anything was read', () => {
    const check = checkBeforeAnswering('How much is that in euros?');
    check([]);

    expect(check([{ name: 'web_search', status: 'ok' }])).not.toBe(COMPUTE_NOW);
  });
  it('stops asking for the arithmetic once calculate has run', () => {
    expect(
      checkBeforeAnswering('Ile zapłacę za 3 bilety normalne?')([
        { name: 'web_search', status: 'ok' },
        { name: 'open_page', status: 'ok' },
        { name: 'calculate', status: 'ok' },
      ])
    ).toBeNull();
  });
});

describe('asksToCompute', () => {
  it.each([
    'Ile zapłacę za 3 bilety normalne na Wawel?',
    'A ile kosztuje w USA? Przelicz na złotówki po dzisiejszym kursie.',
    'Which costs more right now: one bitcoin or one kilogram of gold? By how much in US dollars?',
    'Wie viel spare ich im Jahr gegenüber dem alten Preis?',
    'What is the height difference between the Burj Khalifa and the Shanghai Tower?',
    'Which of the two has the higher population density, and by roughly how much?',
    'O ile punktów procentowych się zmieniła?',
    'A ten prezydent — ile ma lat?',
    'ان کی عمر کتنی ہے؟',
    'Was kostet mich das im Jahr bei 2500 kWh Verbrauch?',
    'Und pro Monat?',
    'By what percentage?',
    'How much is that in euros?',
    'If I leave London at 11:00, what local time do I land in New York?',
    'Ab welchem Ticketpreis pro Jahr lohnt sie sich?',
    'تو 3 تولے کتنے کے ہوں گے؟',
    'Ile procent więcej zarabia się w Niemczech?',
    'تو 250 ڈالر کتنے روپے ہوں گے؟',
    'How much interest would £20,000 earn in a year at this rate, before tax?',
    'Wie viel Zinsen bekomme ich für 10.000 € im Jahr?',
    '5 लाख पर एक साल में कितना ब्याज मिलेगा?',
  ])('recognises a question that needs working out: %s', (question) => {
    expect(asksToCompute(question)).toBe(true);
  });
  it.each([
    'Jaki jest najnowszy iPhone?',
    'Who won the most recent Formula 1 drivers championship?',
    'Wer ist aktuell Bundeskanzler?',
    'Wie hoch ist die Zugspitze?',
    'Ile kosztuje 1 kg jabłek w Biedronce?',
  ])('leaves a plain lookup alone: %s', (question) => {
    expect(asksToCompute(question)).toBe(false);
  });
});

describe('searching when pages could not be read ahead', () => {
  it('falls back to the plain result list when reading ahead finds nothing', async () => {
    const tools = createBrowsingTools({
      goal: 'Big Mac price',
      readSearch: async () => [],
      search: async () => [
        {
          title: 'Big Mac Index',
          url: 'https://bigmac.example/',
          snippet: 'CHF 7.30',
        },
      ],
      loader: { load: jest.fn() },
    });
    const webSearch = tools.find((t) => t.schema.name === 'web_search')!;
    expect(await webSearch.execute({ query: 'Big Mac price' })).toContain(
      'Big Mac Index'
    );
  });
});

describe('the first search keeps the words of the question', () => {
  const searchedFor = async (goal: string, queries: string[]) => {
    const search = jest.fn(async () => []);
    const webSearch = createBrowsingTools({
      goal,
      search,
      loader: { load: jest.fn() },
    }).find((t) => t.schema.name === 'web_search')!;
    for (const query of queries) await webSearch.execute({ query });
    return search.mock.calls.map((call) => (call as unknown[])[0]);
  };

  it('searches with an Urdu question the model turned into garbled English', async () => {
    expect(
      await searchedFor('لاہور میوزیم کب کھلتا ہے؟', [
        'Launchow Museum opening date',
      ])
    ).toEqual(['لاہور میوزیم کب کھلتا ہے؟']);
  });

  it('lets a later search use the model’s own English words', async () => {
    expect(
      await searchedFor('لاہور میوزیم کب کھلتا ہے؟', [
        'Launchow Museum opening date',
        'Lahore Museum timings',
      ])
    ).toEqual(['لاہور میوزیم کب کھلتا ہے؟', 'Lahore Museum timings']);
  });

  it('keeps a query the model wrote in the script of the question', async () => {
    expect(
      await searchedFor('लाल किला देखने का टिकट कितने का है?', [
        'लाल किला टिकट कीमत',
      ])
    ).toEqual(['लाल किला टिकट कीमत']);
  });

  it('keeps the model’s query for a question in Latin script', async () => {
    expect(
      await searchedFor('Ile kosztuje bilet do Wawelu?', ['Wawel bilet cena'])
    ).toEqual(['Wawel bilet cena']);
  });
});

describe('a page behind a bot check', () => {
  const openWith = (loaded: AgentPage) =>
    createBrowsingTools({
      goal: "Katz's pastrami sandwich price",
      search: async () => [],
      loader: { load: async () => loaded },
    }).find((t) => t.schema.name === 'open_page')!;

  it('is refused instead of read when it shows a security check', async () => {
    const result = await openWith(
      page({
        url: 'https://www.chefsresource.com/faq/katz/',
        title: 'Cierpliwości...',
        text: 'Przeprowadzanie weryfikacji zabezpieczeń. Ta witryna jest chroniona przed złośliwymi botami.',
        via: 'render',
      })
    ).execute({ target: 'https://www.chefsresource.com/faq/katz/' });
    expect(result).toContain('cannot be read');
  });

  it('is refused when it links to the challenge service', async () => {
    const result = await openWith(
      page({
        url: 'https://shop.example/item',
        title: 'shop.example',
        text: 'One more step',
        via: 'render',
        links: [
          {
            text: 'Cloudflare',
            url: 'https://www.cloudflare.com/?utm_source=challenge',
          },
        ],
      })
    ).execute({ target: 'https://shop.example/item' });
    expect(result).toContain('cannot be read');
  });

  it('still reads a long article that mentions bots', async () => {
    const result = await openWith(
      page({
        url: 'https://news.example/bots',
        title: 'How sites protect against malicious bots',
        text: 'Pastrami costs $30.95. '.repeat(100),
        via: 'fetch',
      })
    ).execute({ target: 'https://news.example/bots' });
    expect(result).toContain('$30.95');
  });
});

describe('compact browsing limits', () => {
  it('shows fewer and shorter results than the full limits', async () => {
    const results = Array.from({ length: 8 }, (_, index) => ({
      title: `Result ${index + 1}`,
      url: `https://site${index + 1}.example/`,
      snippet: 'word '.repeat(80),
    }));
    const tools = createBrowsingTools({
      goal: 'anything',
      search: async () => results,
      loader: { load: jest.fn() },
      limits: COMPACT_BROWSING_LIMITS,
    });
    const webSearch = tools.find((t) => t.schema.name === 'web_search')!;
    const shown = await webSearch.execute({ query: 'anything' });
    expect(shown).toContain('[4] Result 4');
    expect(shown).not.toContain('[5]');
    expect(webSearch.maxResultChars).toBe(
      COMPACT_BROWSING_LIMITS.searchResultChars
    );
  });
});

describe('pressing a button on a rendered page', () => {
  const menuPage = page({
    url: 'https://bistro.example/menu',
    title: 'Menu',
    text: 'Our menu. Soups and mains.',
    via: 'render',
    controls: [
      { index: 1, label: 'Newsletter' },
      { index: 2, label: 'Show all prices' },
      { index: 3, label: 'Accept cookies' },
    ],
  });
  const expanded = page({
    url: 'https://bistro.example/menu',
    title: 'Menu',
    text: 'Our menu. Tomato soup 18 zł. Pierogi 32 zł.',
    via: 'render',
  });

  const browsing = (press?: jest.Mock) => {
    const tools = createBrowsingTools({
      goal: 'Ile kosztują pierogi w Bistro?',
      search: async () => [],
      loader: { load: async () => menuPage },
      press,
    });
    return {
      names: tools.map((candidate) => candidate.schema.name),
      openPage: tool(tools, 'open_page'),
      click: tool(tools, 'click_on_page'),
    };
  };

  it('lists the buttons under the page, by their own numbers', async () => {
    const { openPage } = browsing(jest.fn());
    const shown = await openPage.execute({ target: menuPage.url });
    expect(shown).toContain('(button 2) Show all prices');
    expect(shown).toContain('call click_on_page');
  });

  it('presses the button and returns the page as it looks afterwards', async () => {
    const press = jest.fn(async () => expanded);
    const { openPage, click } = browsing(press);
    await openPage.execute({ target: menuPage.url });
    const result = await click.execute({ button: '2' });
    expect(press).toHaveBeenCalledWith(menuPage.url, 2, undefined);
    expect(result).toMatch(/^Pressed "Show all prices"\. The page now shows:/);
    expect(result).toContain('Pierogi 32 zł');
  });

  it('refuses a button number the page did not list', async () => {
    const press = jest.fn();
    const { openPage, click } = browsing(press);
    await openPage.execute({ target: menuPage.url });
    expect(await click.execute({ button: '9' })).toMatch(
      /^Error: there is no such button/
    );
    expect(press).not.toHaveBeenCalled();
  });

  it('says so when the page is gone before the press', async () => {
    const { openPage, click } = browsing(jest.fn(async () => null));
    await openPage.execute({ target: menuPage.url });
    expect(await click.execute({ button: '2' })).toMatch(
      /^Error: pressing "Show all prices" did not work/
    );
  });

  it('offers no button tool where pages cannot be pressed', () => {
    expect(browsing().names).not.toContain('click_on_page');
  });

  it('keeps only buttons with a label from a rendered page', () => {
    const parsed = parseRenderedPage(
      JSON.stringify({
        type: 'page-render',
        nonce: 4,
        url: 'https://bistro.example/menu',
        title: 'Menu',
        text: 'Menu',
        links: [],
        controls: [
          { index: 1, label: 'Show more' },
          { index: 'x', label: 'Broken' },
          { index: 3, label: ' ' },
        ],
      }),
      4
    );
    expect(parsed?.controls).toEqual([{ index: 1, label: 'Show more' }]);
  });
});

describe('the hidden page kept for a press', () => {
  const { WebViewPageRenderer } = jest.requireActual(
    '../utils/web/agent/pageRenderer'
  );
  const rendered = (nonce: number, text: string) =>
    JSON.stringify({
      type: 'page-render',
      nonce,
      url: 'https://bistro.example/menu',
      title: 'Menu',
      text,
      links: [],
      controls: [{ index: 1, label: 'Show more' }],
    });

  it('runs the press on the page it rendered, then lets it go after a while', async () => {
    jest.useFakeTimers();
    const renderer = new WebViewPageRenderer();
    const host = { navigate: jest.fn(), run: jest.fn(), reset: jest.fn() };
    renderer.attachHost(host);
    const first = renderer.render('https://bistro.example/menu');
    await Promise.resolve();
    renderer.handleMessage(rendered(host.navigate.mock.calls[0][1], 'Menu'));
    expect((await first)?.controls).toHaveLength(1);
    expect(host.reset).not.toHaveBeenCalled();

    const pressed = renderer.press('https://bistro.example/menu', 1);
    await Promise.resolve();
    await Promise.resolve();
    const [script, nonce] = host.run.mock.calls[0];
    expect(script).toContain('[data-pm-press="1"]');
    renderer.handleMessage(rendered(nonce, 'Menu. Pierogi 32 zł'));
    expect((await pressed)?.text).toContain('Pierogi');

    jest.advanceTimersByTime(90_000);
    expect(host.reset).toHaveBeenCalled();
    expect(await renderer.press('https://bistro.example/menu', 1)).toBeNull();
    jest.useRealTimers();
  });
});

describe('the press script', () => {
  it('is one valid script that presses and then reads the page again', () => {
    const script = buildPressJs(3, 7);
    // eslint-disable-next-line no-new-func
    expect(() => new Function(script)).not.toThrow();
    expect(script.match(/\ntrue;\n/g)).toHaveLength(1);
    expect(script).toContain('nonce: 7');
  });
});

describe('open_page preview', () => {
  it('names the page a numbered target points to', async () => {
    const tools = createBrowsingTools({
      goal: 'Ticket price at the National Museum in Krakow',
      search: async () => [
        { url: 'https://mnk.pl/', title: 'Muzeum Narodowe', snippet: '' },
        {
          url: 'https://mnk.pl/cenniki-i-bilety',
          title: 'Cenniki i bilety',
          snippet: '',
        },
      ],
      loader: { load: jest.fn() },
    });
    await tool(tools, 'web_search').execute({ query: 'mnk bilety' });
    expect(tool(tools, 'open_page').preview?.({ target: '2' })).toBe(
      'mnk.pl/cenniki-i-bilety'
    );
  });

  it('keeps the number when the list has no such result', () => {
    const tools = createBrowsingTools({
      goal: 'x',
      search: async () => [],
      loader: { load: jest.fn() },
    });
    expect(tool(tools, 'open_page').preview?.({ target: '4' })).toBe('4');
  });
});

describe("searching in the model's place", () => {
  const FIRST = 'भारत के वर्तमान मुख्य न्यायाधीश कौन हैं?';
  const FOLLOW_UP = 'उनका कार्यकाल कब तक है?';

  it('searches with the earlier question in front of a short follow-up', () => {
    expect(searchQueryFor(FOLLOW_UP, [FIRST])).toBe(
      'भारत के वर्तमान मुख्य न्यायाधीश कौन हैं उनका कार्यकाल कब तक है'
    );
  });

  it('searches with the question alone when it stands by itself', () => {
    expect(
      searchQueryFor(
        'Who won the 2026 Formula 1 drivers championship and by how many points?',
        ['What is the weather in Mumbai?']
      )
    ).toBe(
      'Who won the 2026 Formula 1 drivers championship and by how many points'
    );
  });

  it('does not repeat the follow-up when the history already ends with it', () => {
    expect(searchQueryFor(FOLLOW_UP, [FIRST, FOLLOW_UP])).toBe(
      'भारत के वर्तमान मुख्य न्यायाधीश कौन हैं उनका कार्यकाल कब तक है'
    );
  });

  it('calls web_search for a question the model answered without any tool', () => {
    expect(searchInsteadOfAnswering(FOLLOW_UP, [FIRST])([])).toEqual({
      name: 'web_search',
      arguments: {
        query: 'भारत के वर्तमान मुख्य न्यायाधीश कौन हैं उनका कार्यकाल कब तक है',
      },
    });
  });

  it.each([
    [
      'a turn that already used a tool',
      FOLLOW_UP,
      [{ name: 'calculate', status: 'ok' }],
    ],
    ['small talk', 'Thanks, great', []],
    ['a question about something nearby', 'Where is the nearest pharmacy?', []],
    [
      'a time-zone question',
      'What time is it in Tokyo if it is 15:00 in Warsaw?',
      [],
    ],
  ])('stays out of %s', (_case, question, uses) => {
    expect(searchInsteadOfAnswering(question, [])(uses)).toBeNull();
  });
});
