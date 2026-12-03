import {
  linkIntentsOf,
  linksWorthOpening,
  pageIsAlreadyOnIntent,
} from '../utils/web/followLinks';
import type { WebSearchResult } from '../utils/web/types';

describe('linkIntentsOf', () => {
  it.each([
    ['What is on the menu at Trattoria Verde?', 'menu'],
    ['Co jest w karcie dań restauracji Verde?', 'menu'],
    ['Was steht auf der Speisekarte vom Verde?', 'menu'],
    ['वर्दे रेस्टोरेंट का मेन्यू क्या है', 'menu'],
    ['ویرڈی ریستوران کا مینو کیا ہے', 'menu'],
    ['How much does Spotify Premium cost?', 'prices'],
    ['Ile kosztuje bilet do Zamku Królewskiego?', 'prices'],
    ['Was kostet der Eintritt ins Museum?', 'prices'],
    ['आईफोन 17 की कीमत क्या है', 'prices'],
    ['آئی فون کی قیمت کتنی ہے', 'prices'],
    ['Do której godziny otwarte jest muzeum?', 'hours'],
    ['What are the opening hours of the library?', 'hours'],
    ['Wann hat das Museum geöffnet?', 'hours'],
    ['दुकान कब खुलती है', 'hours'],
    ['Where can I buy tickets for the zoo?', 'tickets'],
    ['Gdzie kupię bilety na koncert?', 'tickets'],
    ['Eintritt für das Schloss', 'tickets'],
    ['चिड़ियाघर का टिकट', 'tickets'],
    ['ٹکٹ کہاں سے ملے گا', 'tickets'],
  ])('%s -> %s', (question, intent) => {
    expect(linkIntentsOf(question)).toContain(intent);
  });

  it('finds no intent in a plain factual question', () => {
    expect(
      linkIntentsOf('Who designed the Spiral Tower of Lindenhof?')
    ).toEqual([]);
  });
});

describe('pageIsAlreadyOnIntent', () => {
  it('recognises a page whose address or title is the menu', () => {
    expect(
      pageIsAlreadyOnIntent(
        { url: 'https://verde.example/karta-dan', title: 'Verde' },
        ['menu']
      )
    ).toBe(true);
    expect(
      pageIsAlreadyOnIntent(
        { url: 'https://verde.example/', title: 'Verde menu' },
        ['menu']
      )
    ).toBe(true);
  });

  it('is false for a home page and for a question with no intent', () => {
    expect(
      pageIsAlreadyOnIntent({ url: 'https://verde.example/', title: 'Verde' }, [
        'menu',
      ])
    ).toBe(false);
    expect(
      pageIsAlreadyOnIntent(
        { url: 'https://verde.example/menu', title: 'Menu' },
        []
      )
    ).toBe(false);
  });
});

const pageWith = (
  url: string,
  links: { url: string; text: string }[]
): WebSearchResult => ({
  title: 'Home',
  url,
  snippet: '',
  content: 'content',
  links,
});

const choose = (
  question: string,
  pages: WebSearchResult[],
  skip: string[] = []
) =>
  linksWorthOpening({
    question,
    queries: [question],
    pages,
    intents: linkIntentsOf(question),
    skip: new Set(skip),
    max: 3,
  }).map((link) => link.url);

describe('linksWorthOpening', () => {
  const home = 'https://verde.example/';

  it.each([
    ['What is on the menu at Verde?', 'Menu', 'https://verde.example/menu'],
    ['Co jest w karcie dań Verde?', 'Karta dań', 'https://verde.example/karta'],
    [
      'Was steht auf der Speisekarte vom Verde?',
      'Speisekarte',
      'https://verde.example/spk',
    ],
    ['Verde का मेन्यू क्या है', 'मेन्यू', 'https://verde.example/mn'],
    ['Verde کا مینو کیا ہے', 'مینو', 'https://verde.example/mnu'],
    [
      'How much is a ticket to the Verde zoo?',
      'Tickets',
      'https://verde.example/t',
    ],
    [
      'Ile kosztuje wejście, cennik zoo Verde',
      'Cennik',
      'https://verde.example/c',
    ],
    [
      'What are the opening hours of the Verde zoo?',
      'Opening hours',
      'https://verde.example/h',
    ],
  ])('%s opens the matching link', (question, text, url) => {
    const page = pageWith(home, [
      { url, text },
      { url: 'https://verde.example/about', text: 'About us' },
    ]);
    expect(choose(question, [page])).toEqual([url]);
  });

  it('finds an intent word in the path when the link text says only "more"', () => {
    const page = pageWith(home, [
      { url: 'https://verde.example/speisekarte', text: 'Mehr' },
    ]);
    expect(choose('Was steht auf der Speisekarte vom Verde?', [page])).toEqual([
      'https://verde.example/speisekarte',
    ]);
  });

  it.each([
    ['https://facebook.com/verde', 'Menu on Facebook'],
    ['https://www.instagram.com/verde', 'Menu'],
    ['https://www.tripadvisor.com/Restaurant_Review-verde', 'Verde menu'],
    ['https://verde.example/login', 'Log in'],
    ['https://verde.example/cart', 'Cart'],
    ['https://verde.example/terms', 'Terms and conditions'],
    ['https://verde.example/privacy', 'Privacy policy'],
  ])('never opens the dead end %s', (url, text) => {
    const page = pageWith(home, [{ url, text }]);
    expect(choose('What is on the menu at Verde?', [page])).toEqual([]);
  });

  it('opens a menu on another host and a PDF on another host, but not an ordinary foreign link', () => {
    const page = pageWith(home, [
      { url: 'https://menus.example/verde', text: 'Menu' },
      { url: 'https://cdn.example/verde-prices.pdf', text: 'Price list' },
      { url: 'https://partner.example/offers', text: 'Offers' },
    ]);
    expect(
      choose('How much does lunch at Verde cost, price menu?', [page])
    ).toEqual(
      expect.arrayContaining([
        'https://menus.example/verde',
        'https://cdn.example/verde-prices.pdf',
      ])
    );
    expect(
      choose('How much does lunch at Verde cost, price menu?', [page])
    ).not.toContain('https://partner.example/offers');
  });

  it('ranks a PDF above an equally matching page', () => {
    const page = pageWith(home, [
      { url: 'https://verde.example/menu', text: 'Menu' },
      { url: 'https://verde.example/menu.pdf', text: 'Menu' },
    ]);
    expect(choose('What is on the menu at Verde?', [page])[0]).toBe(
      'https://verde.example/menu.pdf'
    );
  });

  it('takes at most three links and skips those already attempted', () => {
    const links = Array.from({ length: 6 }, (_, n) => ({
      url: `https://verde.example/menu-${n}`,
      text: `Menu ${n}`,
    }));
    const page = pageWith(home, links);
    expect(choose('What is on the menu at Verde?', [page])).toHaveLength(3);
    expect(
      choose('What is on the menu at Verde?', [page], [links[0]!.url])
    ).not.toContain(links[0]!.url);
  });

  it('without an intent needs two query terms before it opens a link', () => {
    const question = 'Who designed the Spiral Tower of Lindenhof?';
    const page = pageWith('https://tower.example/', [
      { url: 'https://tower.example/spiral', text: 'Spiral' },
      {
        url: 'https://tower.example/history',
        text: 'Spiral Tower of Lindenhof design',
      },
    ]);
    expect(choose(question, [page])).toEqual(['https://tower.example/history']);
  });

  it('goes from a product list to the product page that matches the query', () => {
    const question = 'Nike Air Max 90 size 44 price';
    const page = pageWith('https://shop.example/nike/shoes', [
      {
        url: 'https://shop.example/p/nike-air-max-90-black',
        text: 'Nike Air Max 90',
      },
      {
        url: 'https://shop.example/p/nike-pegasus-41',
        text: 'Nike Pegasus 41',
      },
      { url: 'https://shop.example/help', text: 'Help' },
    ]);
    const chosen = choose(question, [page]);
    expect(chosen[0]).toBe('https://shop.example/p/nike-air-max-90-black');
    expect(chosen).not.toContain('https://shop.example/help');
  });

  it('opens no link that names none of the venue, brand or model in the question', () => {
    const page = pageWith('https://news.example/', [
      { url: 'https://news.example/fuel-prices', text: 'Fuel Prices' },
      { url: 'https://news.example/cennik-uslug', text: 'Cennik usług' },
    ]);
    expect(
      choose('How much does Spotify Premium cost in India?', [page])
    ).toEqual([]);
  });

  it.each(['Food', 'Drinks', 'Lunch', 'Plans', 'Premium', 'Prices', 'Visit'])(
    'gives no intent bonus to the generic link word %s',
    (text) => {
      const page = pageWith('https://verde.example/', [
        { url: 'https://verde.example/section', text },
      ]);
      expect(
        choose('What is on the menu and prices at Verde?', [page])
      ).toEqual([]);
    }
  );

  it.each(['Price list', 'Preisliste', 'Opening hours', 'Tickets', 'Cennik'])(
    'keeps the specific link word %s',
    (text) => {
      const page = pageWith('https://verde.example/', [
        { url: 'https://verde.example/section', text },
      ]);
      expect(
        choose(
          'Verde price list, Preisliste, opening hours, tickets, cennik?',
          [page]
        )
      ).toEqual(['https://verde.example/section']);
    }
  );

  it('ranks a same-host link above a foreign-host one', () => {
    const page = pageWith('https://verde.example/', [
      { url: 'https://menus.example/verde', text: 'Menu' },
      { url: 'https://verde.example/menu', text: 'Menu' },
    ]);
    expect(choose('What is on the menu at Verde?', [page])[0]).toBe(
      'https://verde.example/menu'
    );
  });

  it.each([
    'https://verde.example/gallery/menu.jpg',
    'https://verde.example/menu.PNG?w=200',
    'https://verde.example/menu.webp',
    'https://verde.example/menu-video.mp4',
    'https://verde.example/menu.svg',
  ])('skips the media link %s', (url) => {
    const page = pageWith('https://verde.example/', [{ url, text: 'Menu' }]);
    expect(choose('What is on the menu at Verde?', [page])).toEqual([]);
  });

  it('opens one language variant of a page, not all of them', () => {
    const page = pageWith('https://verde.example/', [
      { url: 'https://verde.example/de/menu', text: 'Menu' },
      { url: 'https://verde.example/nl/menu', text: 'Menu' },
      { url: 'https://verde.example/en/menu', text: 'Menu' },
      { url: 'https://verde.example/menu?lang=fr', text: 'Menu' },
    ]);
    expect(choose('What is on the menu at Verde?', [page])).toHaveLength(1);
  });

  it('skips a language variant of a page that was already read', () => {
    const page = pageWith('https://verde.example/menu', [
      { url: 'https://verde.example/de/menu', text: 'Menu' },
    ]);
    expect(choose('What is on the menu at Verde?', [page])).toEqual([]);
  });

  it('treats a bare language path as the page it translates', () => {
    const page = pageWith('https://verde.example/', [
      { url: 'https://verde.example/en', text: 'Menu' },
    ]);
    expect(choose('What is on the menu at Verde?', [page])).toEqual([]);
  });
});
