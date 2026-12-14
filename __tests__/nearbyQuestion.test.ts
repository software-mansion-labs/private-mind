import {
  asksAboutSomethingNearby,
  placeIsUnknown,
} from '../utils/web/agent/nearbyQuestion';

describe('a question about a place near the user', () => {
  it.each([
    'Where is the nearest pharmacy?',
    'good pizza near me',
    'Gdzie jest najbliższa apteka?',
    'Jaka restauracja w pobliżu ma dobre opinie?',
    'Welche Apotheke ist in der Nähe geöffnet?',
    'मेरे पास कौन सा अस्पताल है?',
    'میرے قریب کون سا ہسپتال ہے؟',
  ])('is recognised: %s', (question) => {
    expect(asksAboutSomethingNearby(question)).toBe(true);
  });

  it.each([
    'How much is a cheese pizza slice at Joe’s Pizza in New York?',
    'Co jest w menu restauracji Pod Aniołami w Krakowie?',
    'Ile kosztują Nike Air Max 90 w rozmiarze 44?',
  ])('is not seen in a question that names its place: %s', (question) => {
    expect(asksAboutSomethingNearby(question)).toBe(false);
  });
});

describe('where to look for something nearby', () => {
  it.each([
    'Where is the nearest pharmacy open now?',
    'Find a good sushi place near me',
    'Welche Apotheke in der Nähe hat jetzt geöffnet?',
    'Gdzie jest najbliższa apteka?',
  ])('is unknown when the question names no place: %s', (question) => {
    expect(placeIsUnknown(question)).toBe(true);
  });

  it.each([
    'Where is the nearest pharmacy in Kraków?',
    'sushi near Times Square',
    'Najbliższa apteka w Krakowie',
    'Apotheke in der Nähe vom Alexanderplatz',
  ])('is known when the question names a place: %s', (question) => {
    expect(placeIsUnknown(question)).toBe(false);
  });

  it('is known when an earlier message named the city', () => {
    expect(
      placeIsUnknown('Where is the nearest pharmacy?', [
        "I'm staying in Lisbon",
      ])
    ).toBe(false);
  });

  it('is left to the model when the question is not in Latin script', () => {
    expect(placeIsUnknown('मेरे पास कौन सा अस्पताल है?')).toBe(false);
  });

  it('does not apply to a question about something not nearby', () => {
    expect(placeIsUnknown('How tall is the Eiffel Tower?')).toBe(false);
  });
});
