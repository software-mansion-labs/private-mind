import { asksAboutSomethingNearby } from '../utils/web/agent/nearbyQuestion';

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
