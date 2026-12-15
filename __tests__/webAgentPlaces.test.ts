import {
  officialSiteResults,
  placeNameOf,
  placeResults,
} from '../utils/web/agent/placePages';

const replying =
  (routes: [RegExp, unknown][]) =>
  async (url: string): Promise<string> => {
    const hit = routes.find(([pattern]) => pattern.test(url));
    if (!hit) throw new Error(`unexpected ${url}`);
    return JSON.stringify(hit[1]);
  };

describe('placeNameOf', () => {
  it('keeps the name and drops the question words', () => {
    expect(placeNameOf('O której otwierają Muzeum Narodowe w Krakowie?')).toBe(
      'Muzeum Narodowe Krakowie'
    );
    expect(placeNameOf('How much is a ticket to the Louvre?')).toBe('Louvre');
  });
});

describe('placeResults', () => {
  it('returns OpenStreetMap opening hours and the website of the named place', async () => {
    const results = await placeResults(
      'When is the Louvre open?',
      replying([
        [
          /nominatim/,
          [
            {
              name: 'Musée du Louvre',
              display_name: 'Musée du Louvre, Paris',
              osm_type: 'way',
              osm_id: 1,
              extratags: {
                opening_hours: 'Mo,Th,Sa-Su 09:00-18:00; Tu off',
                website: 'https://www.louvre.fr',
              },
            },
          ],
        ],
      ])
    );
    expect(results).toEqual([
      expect.objectContaining({
        url: 'https://www.louvre.fr',
        content: expect.stringContaining(
          'Opening hours (OpenStreetMap): Mo,Th,Sa-Su 09:00-18:00; Tu off'
        ),
      }),
    ]);
  });

  it('drops a place whose name does not match the one asked about', async () => {
    const results = await placeResults(
      'Wann hat das Deutsche Museum geöffnet?',
      replying([
        [
          /nominatim/,
          [
            {
              name: 'DASA Arbeitswelt Ausstellung',
              display_name: 'DASA, Dortmund',
              extratags: { opening_hours: 'Mo-Fr 09:00-17:00' },
            },
          ],
        ],
      ])
    );
    expect(results).toEqual([]);
  });

  it('does not look anything up for a question that is not about a place', async () => {
    const fetchText = jest.fn();
    expect(await placeResults('Who wrote Hamlet?', fetchText)).toEqual([]);
    expect(fetchText).not.toHaveBeenCalled();
  });
});

describe('officialSiteResults', () => {
  it('ignores an article about something else with the same name', async () => {
    const results = await officialSiteResults(
      'Pod Aniołami Kraków menu',
      replying([
        [
          /wikipedia/,
          {
            query: {
              pages: {
                '1': {
                  title: 'Pod Aniołami (serial)',
                  pageprops: { wikibase_item: 'Q1' },
                },
              },
            },
          },
        ],
      ])
    );
    expect(results).toEqual([]);
  });

  it('follows Wikipedia to Wikidata for the official website', async () => {
    const results = await officialSiteResults(
      'Dishoom Covent Garden menu',
      replying([
        [
          /wikipedia/,
          {
            query: {
              pages: {
                '1': {
                  title: 'Dishoom (restaurant)',
                  pageprops: { wikibase_item: 'Q5281975' },
                },
              },
            },
          },
        ],
        [
          /wikidata/,
          {
            claims: {
              P856: [
                {
                  mainsnak: {
                    datavalue: { value: 'https://www.dishoom.com/' },
                  },
                },
              ],
            },
          },
        ],
      ])
    );
    expect(results[0]).toMatchObject({
      url: 'https://www.dishoom.com/',
      title: 'Dishoom (restaurant) — official website (from Wikidata)',
    });
  });
});
