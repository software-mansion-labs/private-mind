import * as fs from 'fs';
import {
  BRAVE_CLOAKED_LINK_PREFIX,
  cloakedDestination,
  uncloakResults,
} from '../utils/web/scrape/braveCloak';
import type { WebSearchResult } from '../utils/web/types';

const NOTICE = fs.readFileSync(
  `${__dirname}/fixtures/braveCloakNotice.html`,
  'utf8'
);
const NIKE =
  'https://www.nike.com/pl/w/czerwony-kurtki-i-bezrekawniki-3abn9z50r7y';
const TOKEN = 'AY07_QV9_I8yaxG4cAEs4jcl3G986wxt3kLw8aspgKhfFF';

const result = (
  url: string,
  title = 'Czerwone kurtki Nike'
): WebSearchResult => ({ title, url, snippet: 'Kurtka męska' });

const noticeFor = (href: string): string =>
  `<p>The link you followed is sending you to <a class="destination x" href="${href}">${href}</a></p>`;

describe('reading where a cloaked Brave link leads', () => {
  it('takes the destination from the notice Brave serves for the link', () => {
    expect(cloakedDestination(NOTICE)).toBe(NIKE);
  });

  it('decodes an escaped query string in the destination', () => {
    expect(
      cloakedDestination(
        noticeFor('https://shop.example/q?size=42&amp;color=red')
      )
    ).toBe('https://shop.example/q?size=42&color=red');
  });

  it('gives nothing for a page that names no destination', () => {
    expect(cloakedDestination('<h1>Something went wrong</h1>')).toBeNull();
  });

  it('refuses a destination that leads back into Brave', () => {
    expect(
      cloakedDestination(noticeFor('https://search.brave.com/settings'))
    ).toBeNull();
  });

  it('refuses a destination that is not a web address', () => {
    expect(
      cloakedDestination(noticeFor('ftp://files.example/kurtka'))
    ).toBeNull();
  });
});

describe('uncloaking a page of results', () => {
  const cloaked = (suffix: string) =>
    result(`${BRAVE_CLOAKED_LINK_PREFIX}${TOKEN}${suffix}`);

  it('swaps each cloaked link for its destination and keeps the rest of the result', async () => {
    const fetched: string[] = [];
    const out = await uncloakResults([cloaked('a')], async (url) => {
      fetched.push(url);
      return NOTICE;
    });

    expect(fetched).toEqual([`${BRAVE_CLOAKED_LINK_PREFIX}${TOKEN}a`]);
    expect(out).toEqual([{ ...cloaked('a'), url: NIKE }]);
  });

  it('leaves a plain link alone without fetching anything', async () => {
    const fetchNotice = jest.fn();
    const plain = result('https://www.zalando.pl/kurtki/');

    expect(await uncloakResults([plain], fetchNotice)).toEqual([plain]);
    expect(fetchNotice).not.toHaveBeenCalled();
  });

  it('drops a result whose link cannot be opened, rather than citing Brave', async () => {
    const out = await uncloakResults(
      [cloaked('a'), cloaked('b')],
      async (url) => {
        if (url.endsWith('b')) throw new Error('Fetch timed out');
        return NOTICE;
      }
    );

    expect(out.map((entry) => entry.url)).toEqual([NIKE]);
  });

  it('keeps one result when two cloaked links lead to the same page', async () => {
    const out = await uncloakResults(
      [cloaked('a'), cloaked('b')],
      async () => NOTICE
    );

    expect(out).toHaveLength(1);
  });
});
