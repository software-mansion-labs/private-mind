import {
  citePricesBySource,
  sourcesFromPages,
} from '../utils/web/agent/agentSources';
import type { AgentPage } from '../utils/web/agent/agentPage';

const page = (url: string, text: string): AgentPage => ({
  url,
  title: url,
  text,
  links: [],
  via: 'fetch',
});

const intro = 'Restauracja Pod Aniołami. '.repeat(20);
const menu = page(
  'https://example.pl/menu',
  `${intro}\nZupy\nPierogi ruskie\n25,00 zł\nŻurek\n19,00 zł`
);
const shop = page('https://shop.example/air-max', 'Nike Air Max 90\n469,00 zł');

describe('a browsing source quotes the place its price came from', () => {
  it('cuts the passage around the price the answer gives', () => {
    const [source] = sourcesFromPages([menu], 'Pierogi ruskie kosztują 25 zł.');
    expect(source!.passage).toContain('Pierogi ruskie · 25,00 zł');
    expect(source!.passage).not.toContain(
      'Restauracja Pod Aniołami. Restauracja'
    );
  });

  it('keeps the start of the page when the answer gives no price', () => {
    const [source] = sourcesFromPages([menu], 'Mają pierogi.');
    expect(source!.passage!.startsWith('Restauracja Pod Aniołami')).toBe(true);
  });

  it('numbers each line by the page that holds its price', () => {
    const answer =
      'Pierogi ruskie: 25,00 zł\nAir Max 90: 469,00 zł\nSmacznego!';
    const sources = sourcesFromPages([menu, shop], answer);
    const cited = citePricesBySource(answer, sources);
    const ordinalOf = (url: string) =>
      sources.find((s) => s.url === url)!.ordinal;
    expect(cited).toBe(
      `Pierogi ruskie: 25,00 zł [${ordinalOf(menu.url)}]\nAir Max 90: 469,00 zł [${ordinalOf(shop.url)}]\nSmacznego!`
    );
  });

  it('leaves a table row and an already cited line alone', () => {
    const answer = '| Pierogi | 25,00 zł |\nPierogi 25,00 zł [2]';
    const sources = sourcesFromPages([menu], answer);
    expect(citePricesBySource(answer, sources)).toBe(answer);
  });
});
