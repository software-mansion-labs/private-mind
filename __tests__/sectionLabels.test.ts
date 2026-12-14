import { labelPricesWithSection } from '../utils/web/agent/sectionLabels';

const branch = (name: string, address: string, price: string): string[] => [
  name,
  address,
  'Zobacz stronę oddziału',
  'Kup bilet do oddziału',
  'Ceny biletów:',
  `Normalny: ${price} / os.`,
];

const museumPage = [
  ...branch('Gmach Główny', 'al. 3 Maja 1, 30-062 Kraków', '45 zł'),
  ...branch('Arsenał', 'ul. Pijarska 8, 31-015 Kraków', '18 zł'),
  ...branch('Czapscy', 'ul. Piłsudskiego 12, 31-109 Kraków', '18 zł'),
].join('\n');

describe('labelPricesWithSection', () => {
  it('names the branch each repeated price list belongs to', () => {
    const priced = labelPricesWithSection(museumPage)
      .split('\n')
      .filter((line) => line.includes('zł'));

    expect(priced).toEqual([
      'Gmach Główny — Normalny: 45 zł / os.',
      'Arsenał — Normalny: 18 zł / os.',
      'Czapscy — Normalny: 18 zł / os.',
    ]);
  });

  it('does not take a call to action repeated across the page for a title', () => {
    const labelled = labelPricesWithSection(museumPage);

    expect(labelled).not.toContain('Kup bilet do oddziału —');
    expect(labelled).not.toContain('Zobacz stronę oddziału —');
  });

  it('leaves a price alone when its title is too far above it', () => {
    const page = [
      'Biblioteka',
      ...Array.from({ length: 9 }, (_, index) => `wiersz ${index + 1}`),
      'Normalny: 10 zł',
    ].join('\n');

    expect(labelPricesWithSection(page)).toBe(page);
  });

  it('labels only the first price after a title', () => {
    const page = ['Sukiennice', 'Normalny: 35 zł', 'Ulgowy: 25 zł'].join('\n');

    expect(labelPricesWithSection(page)).toBe(
      ['Sukiennice', 'Sukiennice — Normalny: 35 zł', 'Ulgowy: 25 zł'].join('\n')
    );
  });

  it('keeps a page without prices unchanged', () => {
    const page = 'Godziny otwarcia\nwt–nd 10:00–18:00';

    expect(labelPricesWithSection(page)).toBe(page);
  });
});
