import {
  extractArticle,
  joinSplitAmounts,
  looksLikeBotWall,
} from '../utils/web/url/extractArticle';

const html = `
<!DOCTYPE html>
<html>
  <head>
    <title>Fallback Title</title>
    <meta property="og:title" content="Reanimated Docs" />
  </head>
  <body>
    <nav>Home About <a href="/login">Login</a></nav>
    <header>Site header junk</header>
    <article>
      <h1>Reanimated</h1>
      <p>Reanimated lets you build smooth animations on the UI thread.</p>
      <script>console.log('tracking');</script>
    </article>
    <footer>Cookie banner &amp; ads</footer>
  </body>
</html>`;

class FakeXhr {
  static body = '';
  static bytes: Uint8Array | null = null;
  static ok = true;
  static chunkSize: number | null = null;
  static contentType: string | null = null;

  status = 0;
  statusText = '';
  response: ArrayBuffer | null = null;
  responseType = '';
  readyState = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onprogress: ((event: { loaded: number }) => void) | null = null;
  onreadystatechange: (() => void) | null = null;
  aborted = false;

  open() {}
  setRequestHeader() {}
  getResponseHeader(name: string): string | null {
    return name.toLowerCase() === 'content-type' ? FakeXhr.contentType : null;
  }
  abort() {
    this.aborted = true;
  }
  send() {
    const body = FakeXhr.body;
    this.readyState = 2;
    this.onreadystatechange?.();
    if (this.aborted) return;
    if (FakeXhr.chunkSize) {
      for (let at = 0; at < body.length; at += FakeXhr.chunkSize) {
        if (this.aborted) return;
        this.onprogress?.({
          loaded: Math.min(at + FakeXhr.chunkSize, body.length),
        });
      }
    }
    if (this.aborted) return;
    this.status = FakeXhr.ok ? 200 : 500;
    this.statusText = FakeXhr.ok ? 'OK' : 'Error';
    const bytes = FakeXhr.bytes ?? new TextEncoder().encode(body);
    this.response = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength
    ) as ArrayBuffer;
    this.onload?.();
  }
}

const mockFetch = (body: string, ok = true) => {
  FakeXhr.body = body;
  FakeXhr.bytes = null;
  FakeXhr.ok = ok;
  FakeXhr.chunkSize = null;
  FakeXhr.contentType = null;
  (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = FakeXhr;
  return FakeXhr;
};

describe('extractArticle', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('extracts main-article text and strips nav/header/footer/scripts', async () => {
    mockFetch(html);
    const article = await extractArticle('https://docs.swmansion.com/x');

    expect(article.text).toContain('smooth animations on the UI thread');
    expect(article.text).not.toContain('Login');
    expect(article.text).not.toContain('Site header junk');
    expect(article.text).not.toContain('Cookie banner');
    expect(article.text).not.toContain('tracking');
  });

  it('drops reference furniture and citation markers', async () => {
    const wiki = `
      <html><body><article>
        <p>Emmanuel Macron has served as President of France since 2017.[ 12 ]</p>
        <p>↑ Noor Haq, Sana (1 July 2023). "Protests are sweeping France".</p>
        <p>Miller, Anna (2020). A real sentence that merely cites.</p>
        <p>Archived from the original on 30 June 2023. Retrieved 1 July 2023.</p>
      </article></body></html>`;
    mockFetch(wiki);
    const article = await extractArticle('https://en.wikipedia.org/wiki/X');
    expect(article.text).toContain('President of France since 2017.');
    expect(article.text).not.toContain('[ 12 ]');
    expect(article.text).not.toContain('Noor Haq');
    expect(article.text).not.toContain('Archived from the original');
    expect(article.text).toContain('A real sentence that merely cites.');
  });

  it('removes data-mw template wikitext before flattening tags', async () => {
    const wiki = `
      <html><body><article>
        <span data-mw='{"parts":[{"template":{"target":"x","params":{"note":{"wt":"<! -- [[Jean Castex]] -->"},"term_start":{"wt":"14 May 2017"}}}}]}'>Macron</span>
        <p>The actual article text about the presidency.</p>
      </article></body></html>`;
    mockFetch(wiki);
    const article = await extractArticle('https://en.wikipedia.org/wiki/X');
    expect(article.text).toContain('The actual article text');
    expect(article.text).not.toContain('term_start');
    expect(article.text).not.toContain('Jean Castex');
  });

  it('prefers the og:title, falling back to the hostname', async () => {
    mockFetch(html);
    const withTitle = await extractArticle('https://docs.swmansion.com/x');
    expect(withTitle.title).toBe('Reanimated Docs');

    mockFetch('<html><body><p>no title here</p></body></html>');
    const noTitle = await extractArticle('https://www.example.com/page');
    expect(noTitle.title).toBe('example.com');
  });

  it('decodes a windows-1250 page by its meta charset when the header has none', async () => {
    const xhr = mockFetch('');
    xhr.contentType = 'text/html';
    const head =
      '<html><head><meta charset="windows-1250"><title>Cennik</title></head><body><main><p>';
    const body = 'Bilet ulgowy kosztuje 12 z';
    const tail = ' od kwietnia. Kasa czynna codziennie do wieczora.'.repeat(3);
    xhr.bytes = Uint8Array.from([
      ...new TextEncoder().encode(head),
      ...new TextEncoder().encode(body),
      0xb3,
      ...new TextEncoder().encode(tail),
      ...new TextEncoder().encode('</p></main></body></html>'),
    ]);

    const article = await extractArticle('https://example.com/cennik');

    expect(article.text).toContain('12 zł');
  });

  it('trusts the header charset over the meta tag', async () => {
    const xhr = mockFetch('');
    xhr.contentType = 'text/html; charset=iso-8859-2';
    xhr.bytes = Uint8Array.from([
      ...new TextEncoder().encode(
        '<html><head><meta charset="windows-1252"></head><body><main><p>Cena od 5 z'
      ),
      0xb3,
      ...new TextEncoder().encode(
        ' za sztukę w hurcie, dostawa w dwa dni robocze na terenie kraju.'.repeat(
          3
        ) + '</p></main></body></html>'
      ),
    ]);

    const article = await extractArticle('https://example.com/hurt');

    expect(article.text).toContain('5 zł');
  });

  it('keeps the price inside a buy-box form and drops its controls', async () => {
    mockFetch(
      `<html><body><main><h1>Buty biegowe</h1>
      <form class="buy-box" action="/cart">
        <div class="price">219,99 zł</div>
        <select name="size"><option>Wybierz rozmiar</option><option>41</option><option>42</option></select>
        <button type="submit">Dodaj do koszyka</button>
      </form>
      ${'<p>Lekkie buty do biegania po asfalcie, z amortyzacją na długie dystanse.</p>'.repeat(3)}
      </main></body></html>`
    );
    const article = await extractArticle('https://sklep.example/buty');
    expect(article.text).toContain('219,99 zł');
    expect(article.text).not.toContain('Wybierz rozmiar');
    expect(article.text).not.toContain('Dodaj do koszyka');
  });

  it('folds a title spread over several lines into one, so the source header stays a line', async () => {
    mockFetch(
      '<html><head><title>\n    Karta graficzna\n\t\tRTX 5080\n  </title></head><body><p>x</p></body></html>'
    );
    const fromTitle = await extractArticle('https://example.com/a');
    expect(fromTitle.title).toBe('Karta graficzna RTX 5080');

    mockFetch(
      '<html><head><meta property="og:title" content="Sklep\n  online" /></head><body><p>x</p></body></html>'
    );
    const fromOg = await extractArticle('https://example.com/b');
    expect(fromOg.title).toBe('Sklep online');
  });

  it('throws on a non-ok response', async () => {
    mockFetch('', false);
    await expect(extractArticle('https://x.com')).rejects.toThrow();
  });

  it('refuses to fetch a private-range host without hitting the network', async () => {
    const fetchSpy = jest.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    await expect(extractArticle('http://192.168.1.1/admin')).rejects.toThrow();
    await expect(extractArticle('http://127.0.0.1/')).rejects.toThrow();
    await expect(
      extractArticle('http://169.254.169.254/latest/meta-data')
    ).rejects.toThrow();
    await expect(extractArticle('http://localhost:8080/')).rejects.toThrow();
    await expect(extractArticle('http://10.0.0.5/')).rejects.toThrow();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('falls back to JSON-LD when the page body is a JS shell', async () => {
    const body =
      'Pogoda w Krakowie: temperatura 24 stopnie, cisnienie 1021 hPa, wiatr 7 km/h, opady 0 mm przez caly dzien.';
    const shell = `<html><head>
      <title>Pogoda Krakow</title>
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Article',
        'headline': 'Pogoda Krakow',
        'articleBody': body,
      })}</script>
      </head><body><div id="root"></div></body></html>`;
    mockFetch(shell);

    const article = await extractArticle('https://pogoda.example/krakow');
    expect(article.text).toContain('1021 hPa');
    expect(article.text).toContain('Pogoda Krakow');
  });

  it('falls back to the meta description when there is no JSON-LD', async () => {
    const description =
      'Prognoza pogody dla Krakowa: temperatura 24 stopnie, cisnienie 1021 hPa, wiatr 7 km/h i brak opadow w ciagu dnia.';
    const shell = `<html><head>
      <title>Pogoda</title>
      <meta name="description" content="${description}" />
      </head><body><div id="app"></div></body></html>`;
    mockFetch(shell);

    const article = await extractArticle('https://pogoda.example/krakow');
    expect(article.text).toContain('1021 hPa');
  });

  it('keeps real body text instead of the shorter meta description', async () => {
    mockFetch(html);
    const article = await extractArticle('https://docs.swmansion.com/x');

    expect(article.text).toContain('smooth animations on the UI thread');
  });

  it('returns no text for a challenge page even when it carries metadata', async () => {
    const shell = `<html><head>
      <meta name="description" content="Just a moment while we verify your browser before continuing to the site." />
      </head><body><div id="challenge-form"></div></body></html>`;
    mockFetch(shell);

    const article = await extractArticle('https://blocked.example/x');
    expect(article.text).toBe('');
  });

  it('stops a body that passes the cap, declared or not', async () => {
    mockFetch('x'.repeat(3_000_000));
    FakeXhr.chunkSize = 250_000;
    await expect(extractArticle('https://example.com/huge')).rejects.toThrow(
      /too large/i
    );
  });

  it('stops an oversized body that arrives in one piece', async () => {
    mockFetch('x'.repeat(3_000_000));
    await expect(extractArticle('https://example.com/huge')).rejects.toThrow(
      /too large/i
    );
  });

  it('drops a long run of bare menu labels rendered outside <nav>', async () => {
    const menu = Array.from(
      { length: 12 },
      (_, i) => `<div>Kategoria sklepu ${'x'.repeat((i % 3) + 2)}</div>`
    )
      .join('')
      .replace(/\d/g, '');
    const page = `<html><body>${menu}<article>
      <p>${'GeForce RTX 5080 kosztuje 5 999,00 zł w tym sklepie. '.repeat(10)}</p>
      </article></body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://shop.example/gpu');
    expect(article.text).toContain('5 999,00 zł');
    expect(article.text).not.toContain('Kategoria sklepu');
  });

  it('drops a filter rail whose only digits are facet counts and promo badges', async () => {
    const facets = [
      'Gaming i streaming ( 142 )',
      'Laptopy do gier ( 57 )',
      'Podzespoly do gier ( 41 )',
      'Karty graficzne ( 51 )',
      'Filtry',
      'Wyczysc wszystkie',
      'Zasilacz UPS -25% ( 14 )',
      'Monitory iiyama -15% ( 3 )',
      'Raty 0% ( 30 )',
      'Pokaz wszystkie filtry',
    ]
      .map((line) => `<div>${line}</div>`)
      .join('');
    const page = `<html><body>${facets}<article>
      <p>${'GeForce RTX 5080 kosztuje 6 499,00 zl w tym sklepie. '.repeat(10)}</p>
      </article></body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://shop.example/gpu');
    expect(article.text).toContain('6 499,00 zl');
    expect(article.text).not.toContain('Karty graficzne');
    expect(article.text).not.toContain('Zasilacz UPS');
  });

  it('keeps a run of figure-only cells, which carry no label to strip', async () => {
    const cells = ['12%', '31%', '48%', '55%', '61%', '70%', '82%', '91%']
      .map((cell) => `<td>${cell}</td>`)
      .join('');
    const page = `<html><body><article><table><tr>${cells}</tr></table>
      <p>${'Szansa opadow w kolejnych godzinach dnia. '.repeat(6)}</p>
      </article></body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://weather.example/rain');
    expect(article.text).toContain('91%');
  });

  it('keeps short data lines — digits and punctuation are not menu chrome', async () => {
    const rows = [
      'Jutro',
      '31°C',
      '19°C',
      'Pojutrze',
      '28°C',
      '17°C',
      'Sobota',
      '25°C',
      '15°C',
    ]
      .map((cell) => `<td>${cell}</td>`)
      .join('');
    const page = `<html><body><article><table><tr>${rows}</tr></table>
      <p>${'Prognoza pogody dla Krakowa na najbliższe dni. '.repeat(6)}</p>
      </article></body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://weather.example/krakow');
    expect(article.text).toContain('31°C');
    expect(article.text).toContain('Jutro');
  });

  it('keeps a full page that merely ships challenge-platform telemetry', async () => {
    const listing = `
      <html><head><title>Karty graficzne RTX 5080 - x-kom.pl</title>
      <script>d.innerHTML="var a=document.createElement('script');a.src='/cdn-cgi/challenge-platform/scripts/jsd/main.js';"</script>
      </head><body><article>
        <p>${'GeForce RTX 5080 16GB GDDR7, 5 559 zł, dostępny w sklepie. '.repeat(30)}</p>
      </article></body></html>`;
    mockFetch(listing);

    const article = await extractArticle('https://www.x-kom.pl/g-5/c/346');
    expect(article.text).toContain('5 559 zł');
    expect(article.text.length).toBeGreaterThan(800);
  });

  it('still blanks an interstitial: markers plus no real text', async () => {
    const interstitial = `
      <html><head><title>Just a moment...</title></head>
      <body><form id="challenge-form" action="/challenge"></form>
      <p>Checking your browser before accessing example.com</p></body></html>`;
    mockFetch(interstitial);

    const article = await extractArticle('https://blocked.example/page');
    expect(article.text).toBe('');
  });

  it('refuses a PDF on its declared type, before reading the body', async () => {
    const xhr = mockFetch('%PDF-1.5 binary noise'.repeat(50));
    xhr.contentType = 'application/pdf';

    await expect(
      extractArticle('https://arxiv.org/pdf/1706.03762')
    ).rejects.toThrow(/unsupported content type/i);
  });

  it('refuses a binary body that was declared as html', async () => {
    const xhr = mockFetch('%PDF-1.5 binary noise'.repeat(50));
    xhr.contentType = 'text/html; charset=utf-8';

    await expect(extractArticle('https://example.com/report')).rejects.toThrow(
      /binary body/i
    );
  });

  it('still accepts a page whose type is declared with a charset', async () => {
    const xhr = mockFetch(html);
    xhr.contentType = 'text/html; charset=UTF-8';

    const article = await extractArticle('https://docs.swmansion.com/x');
    expect(article.text).toContain('smooth animations on the UI thread');
  });
});

describe('extractArticle — structured product data', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const productPage = (ldJson: unknown) => `<html><head>
    <title>RTX 4070 - Allegro</title>
    <script type="application/ld+json">${JSON.stringify(ldJson)}</script>
    </head><body><article><p>${'Karta graficzna do gier w wysokiej rozdzielczości. '.repeat(6)}</p></article></body></html>`;

  it('extracts name, price, currency and normalized availability from a single Product/Offer', async () => {
    mockFetch(
      productPage({
        '@context': 'https://schema.org',
        '@type': 'Product',
        'name': 'RTX 4070',
        'offers': {
          '@type': 'Offer',
          'price': '2199.00',
          'priceCurrency': 'PLN',
          'availability': 'https://schema.org/InStock',
        },
      })
    );

    const article = await extractArticle('https://allegro.pl/oferta/rtx-4070');
    expect(article.product).toEqual({
      name: 'RTX 4070',
      price: '2199.00',
      currency: 'PLN',
      availability: 'in stock',
    });
  });

  it('accepts an array-wrapped offer, taking the single agreeing price', async () => {
    mockFetch(
      productPage({
        '@type': 'Product',
        'name': 'RTX 4070',
        'offers': [
          { '@type': 'Offer', 'price': '2349', 'priceCurrency': 'PLN' },
        ],
      })
    );

    const article = await extractArticle('https://ceneo.pl/rtx-4070');
    expect(article.product).toEqual({
      name: 'RTX 4070',
      price: '2349',
      currency: 'PLN',
      availability: undefined,
    });
  });

  it('keeps only the name when several offers disagree on price — no single answer to trust', async () => {
    mockFetch(
      productPage({
        '@type': 'Product',
        'name': 'RTX 4070',
        'offers': [
          { '@type': 'Offer', 'price': '2199', 'priceCurrency': 'PLN' },
          { '@type': 'Offer', 'price': '2599', 'priceCurrency': 'PLN' },
        ],
      })
    );

    const article = await extractArticle('https://allegro.pl/oferta/rtx-4070');
    expect(article.product).toEqual({ name: 'RTX 4070' });
  });

  it('leaves product unset for a category page listing several distinct products', async () => {
    mockFetch(
      productPage([
        {
          '@type': 'Product',
          'name': 'RTX 4070',
          'offers': { price: '2199', priceCurrency: 'PLN' },
        },
        {
          '@type': 'Product',
          'name': 'RTX 4060',
          'offers': { price: '1499', priceCurrency: 'PLN' },
        },
      ])
    );

    const article = await extractArticle(
      'https://allegro.pl/kategoria/karty-graficzne'
    );
    expect(article.product).toBeUndefined();
  });

  it('ignores a lone Product node when the page declares itself a non-product page (F20)', async () => {
    const html = `<html><head>
      <title>Mieszkania do wynajęcia - Warszawa</title>
      <meta property="og:type" content="website" />
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Product',
        'name': 'Kawalerka 40m2 Mokotów',
        'offers': { price: '2800', priceCurrency: 'PLN' },
      })}</script>
      </head><body><article><p>${'Wiele ogłoszeń wynajmu mieszkań w Warszawie. '.repeat(6)}</p></article></body></html>`;
    mockFetch(html);

    const article = await extractArticle(
      'https://olx.pl/nieruchomosci/wynajem'
    );
    expect(article.product).toBeUndefined();
  });

  it('still trusts a lone Product node when og:type is absent', async () => {
    mockFetch(
      productPage({
        '@type': 'Product',
        'name': 'RTX 4070',
        'offers': { price: '2199', priceCurrency: 'PLN' },
      })
    );
    const article = await extractArticle('https://allegro.pl/oferta/rtx-4070');
    expect(article.product?.price).toBe('2199');
  });

  it('still trusts a lone Product node when og:type explicitly says product', async () => {
    const html = `<html><head>
      <title>RTX 4070 - Allegro</title>
      <meta property="og:type" content="product" />
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'Product',
        'name': 'RTX 4070',
        'offers': { price: '2199', priceCurrency: 'PLN' },
      })}</script>
      </head><body><article><p>${'Karta graficzna do gier. '.repeat(6)}</p></article></body></html>`;
    mockFetch(html);
    const article = await extractArticle('https://allegro.pl/oferta/rtx-4070');
    expect(article.product?.price).toBe('2199');
  });

  it('falls back to Open Graph product meta tags when there is no Product JSON-LD', async () => {
    const page = `<html><head>
      <title>Nike Air Max 90</title>
      <meta property="product:price:amount" content="649.99" />
      <meta property="product:price:currency" content="PLN" />
      </head><body><article><p>${'Buty sportowe do biegania. '.repeat(6)}</p></article></body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://nike.com/air-max-90');
    expect(article.product).toEqual({ price: '649.99', currency: 'PLN' });
  });

  it('leaves product undefined when the page has neither JSON-LD Product nor OG product tags', async () => {
    mockFetch(html);
    const article = await extractArticle('https://docs.swmansion.com/x');
    expect(article.product).toBeUndefined();
  });

  it('finds the Product node nested inside a @graph array', async () => {
    mockFetch(
      productPage({
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'WebPage', 'name': 'RTX 4070 - Allegro' },
          {
            '@type': 'Product',
            'name': 'RTX 4070',
            'offers': { price: '2199', priceCurrency: 'PLN' },
          },
        ],
      })
    );

    const article = await extractArticle('https://allegro.pl/oferta/rtx-4070');
    expect(article.product).toEqual({
      name: 'RTX 4070',
      price: '2199',
      currency: 'PLN',
      availability: undefined,
    });
  });

  it('unwraps a Product nested under BuyAction.object', async () => {
    mockFetch(
      productPage({
        '@context': 'https://schema.org',
        '@type': 'BuyAction',
        'object': {
          '@type': 'Product',
          'name': 'iPhone 17 Pro 256GB',
          'offers': { price: '5964.26', priceCurrency: 'PLN' },
        },
      })
    );
    const article = await extractArticle('https://shop.example/iphone');
    expect(article.product).toMatchObject({
      name: 'iPhone 17 Pro 256GB',
      price: '5964.26',
      currency: 'PLN',
    });
  });

  it('trusts a Product on a page whose og:type is written og:product', async () => {
    mockFetch(
      `<html><head><meta property="og:type" content="og:product" />
      <script type="application/ld+json">${JSON.stringify({
        '@type': 'BuyAction',
        'object': {
          '@type': 'Product',
          'name': 'iPhone 17 Pro',
          'offers': { price: '5964', priceCurrency: 'PLN' },
        },
      })}</script></head><body><article><p>${'Smartfon. '.repeat(30)}</p></article></body></html>`
    );
    const article = await extractArticle('https://shop.example/iphone');
    expect(article.product).toMatchObject({
      name: 'iPhone 17 Pro',
      price: '5964',
    });
  });

  it('takes the ProductGroup with the most variants when a page carries several', async () => {
    mockFetch(
      productPage([
        { '@type': 'ProductGroup', 'name': 'Reviews only' },
        {
          '@type': 'ProductGroup',
          'name': 'Galaxy S25 Ultra',
          'hasVariant': [
            { '@type': 'Product', 'name': '256GB' },
            { '@type': 'Product', 'name': '512GB' },
          ],
        },
      ])
    );
    const article = await extractArticle('https://shop.example/s25');
    expect(article.product?.variants).toEqual(['256GB', '512GB']);
  });

  it('unwraps a Product held by a WebPage mainEntity', async () => {
    mockFetch(
      productPage({
        '@type': 'WebPage',
        'mainEntity': {
          '@type': 'Product',
          'name': 'RTX 4070',
          'offers': { price: '2199', priceCurrency: 'PLN' },
        },
      })
    );
    const article = await extractArticle('https://shop.example/rtx');
    expect(article.product).toMatchObject({ name: 'RTX 4070', price: '2199' });
  });

  it('reads a Product from a potentialAction inside a @graph', async () => {
    mockFetch(
      productPage({
        '@graph': [
          {
            '@type': 'WebPage',
            'potentialAction': {
              '@type': 'BuyAction',
              'object': {
                '@type': 'Product',
                'name': 'Pegasus 41',
                'offers': { price: '352.6', priceCurrency: 'PLN' },
              },
            },
          },
        ],
      })
    );
    const article = await extractArticle('https://shop.example/pegasus');
    expect(article.product).toMatchObject({ name: 'Pegasus 41' });
  });

  const listProduct = (n: number, withOffer = true) => ({
    '@type': 'ListItem',
    'position': n,
    'item': {
      '@type': 'Product',
      'name': `Jacket ${n}`,
      'url': `https://shop.example/p/${n}`,
      ...(withOffer
        ? {
            offers: {
              '@type': 'Offer',
              'price': String(100 + n),
              'priceCurrency': 'PLN',
              'availability': 'https://schema.org/InStock',
            },
          }
        : {}),
    },
  });

  it('reads the Products of an ItemList into a compact list', async () => {
    mockFetch(
      productPage({
        '@type': 'ItemList',
        'itemListElement': [1, 2, 3].map((n) => listProduct(n)),
      })
    );
    const article = await extractArticle('https://shop.example/jackets');
    expect(article.product?.price).toBeUndefined();
    expect(article.product?.items).toEqual([
      {
        name: 'Jacket 1',
        price: '101',
        currency: 'PLN',
        availability: 'in stock',
        url: 'https://shop.example/p/1',
      },
      expect.objectContaining({ name: 'Jacket 2', price: '102' }),
      expect.objectContaining({ name: 'Jacket 3', price: '103' }),
    ]);
  });

  it('caps an ItemList at ten products', async () => {
    mockFetch(
      productPage({
        '@type': 'ItemList',
        'itemListElement': Array.from({ length: 25 }, (_, n) =>
          listProduct(n + 1)
        ),
      })
    );
    const article = await extractArticle('https://shop.example/jackets');
    expect(article.product?.items).toHaveLength(10);
  });

  it('reads an ItemList found in a @graph even when the page says og:type website', async () => {
    mockFetch(
      `<html><head><meta property="og:type" content="website" />
      <script type="application/ld+json">${JSON.stringify({
        '@graph': [
          { '@type': 'WebPage' },
          {
            '@type': 'ItemList',
            'itemListElement': [listProduct(1), listProduct(2)],
          },
        ],
      })}</script></head><body><article><p>${'Katalog kurtek. '.repeat(20)}</p></article></body></html>`
    );
    const article = await extractArticle('https://shop.example/jackets');
    expect(article.product?.items).toHaveLength(2);
  });

  it('keeps a lone Product in an ItemList on the single-product path', async () => {
    mockFetch(
      productPage({
        '@type': 'ItemList',
        'itemListElement': [listProduct(1)],
      })
    );
    const article = await extractArticle('https://shop.example/jackets');
    expect(article.product).toMatchObject({ name: 'Jacket 1', price: '101' });
    expect(article.product?.items).toBeUndefined();
  });

  it('lists the variants of a ProductGroup when none carries a price', async () => {
    mockFetch(
      productPage({
        '@type': 'ProductGroup',
        'name': 'Galaxy S25 Ultra',
        'hasVariant': [
          { '@type': 'Product', 'name': 'Galaxy S25 Ultra 256GB Black' },
          { '@type': 'Product', 'size': '512GB', 'color': 'Silver' },
          { '@type': 'Product', 'name': 'Galaxy S25 Ultra 256GB Black' },
        ],
      })
    );
    const article = await extractArticle('https://shop.example/s25');
    expect(article.product).toEqual(
      expect.objectContaining({
        name: 'Galaxy S25 Ultra',
        variants: ['Galaxy S25 Ultra 256GB Black', '512GB, Silver'],
      })
    );
    expect(article.product?.price).toBeUndefined();
  });

  it('still reads product data placed past the parse limit of a long page', async () => {
    const group = {
      '@type': 'ProductGroup',
      'name': 'Galaxy S25 Ultra',
      'hasVariant': [
        { '@type': 'Product', 'name': 'Galaxy S25 Ultra 256GB Black' },
        { '@type': 'Product', 'name': 'Galaxy S25 Ultra 512GB Silver' },
      ],
    };
    mockFetch(
      `<html><head><title>Galaxy S25 Ultra</title></head><body><article><p>${'Smartfon z dużym ekranem i aparatem. '.repeat(20_000)}</p></article><script type="application/ld+json">${JSON.stringify(group)}</script></body></html>`
    );
    const article = await extractArticle('https://shop.example/s25-long');
    expect(article.product?.variants).toEqual([
      'Galaxy S25 Ultra 256GB Black',
      'Galaxy S25 Ultra 512GB Silver',
    ]);
  });

  it('lists priced variants of a ProductGroup as items', async () => {
    mockFetch(
      productPage({
        '@type': 'ProductGroup',
        'name': 'Samba OG',
        'hasVariant': [
          {
            '@type': 'Product',
            'name': 'Samba OG 42',
            'offers': { price: '449', priceCurrency: 'PLN' },
          },
          {
            '@type': 'Product',
            'name': 'Samba OG 43',
            'offers': { price: '449', priceCurrency: 'PLN' },
          },
        ],
      })
    );
    const article = await extractArticle('https://shop.example/samba');
    expect(article.product?.items).toHaveLength(2);
  });

  it('sanitizes names, prices and urls in lists and variants', async () => {
    mockFetch(
      productPage({
        '@type': 'ItemList',
        'itemListElement': [
          {
            '@type': 'Product',
            'name': 'Jack\u202eet',
            'offers': { price: '10', priceCurrency: 'PLN' },
          },
          {
            '@type': 'Product',
            'name': 'Coat',
            'offers': { price: '20', priceCurrency: 'PLN' },
          },
        ],
      })
    );
    const article = await extractArticle('https://shop.example/jackets');
    expect(article.product?.items?.[0]?.name).toBe('Jacket');
  });
});

describe('looksLikeBotWall', () => {
  it('flags a challenge title regardless of body', () => {
    expect(looksLikeBotWall('some body text', 'Just a moment...')).toBe(true);
    expect(looksLikeBotWall('', 'Attention Required! | Cloudflare')).toBe(true);
  });

  it('flags a short challenge body', () => {
    expect(
      looksLikeBotWall(
        'Please enable JavaScript and cookies to continue browsing this site.'
      )
    ).toBe(true);
    expect(
      looksLikeBotWall('Checking your browser before accessing example.com')
    ).toBe(true);
  });

  it('does not flag a long article that merely mentions verification', () => {
    const article = `Sites often show verify you are human prompts. ${'More analysis. '.repeat(80)}`;
    expect(looksLikeBotWall(article, 'How bot detection works')).toBe(false);
  });

  it('does not flag ordinary short text', () => {
    expect(looksLikeBotWall('Concert tickets on sale from May 10th.')).toBe(
      false
    );
  });
});

describe('extractArticle — external abort signal', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('rejects when the external signal aborts mid-fetch', async () => {
    class HangingXhr extends FakeXhr {
      send() {}
    }
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest =
      HangingXhr;

    const controller = new AbortController();
    const pending = extractArticle(
      'https://docs.swmansion.com/x',
      5000,
      controller.signal
    );
    controller.abort();
    await expect(pending).rejects.toThrow(/aborted/i);
  });

  it('rejects immediately when the signal is already aborted', async () => {
    mockFetch('<html></html>');

    const controller = new AbortController();
    controller.abort();
    await expect(
      extractArticle('https://docs.swmansion.com/x', 5000, controller.signal)
    ).rejects.toThrow(/aborted/i);
  });
});

describe('sibling blocks group into records (live-found: Nowy Sącz weather)', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const forecast = `
<html><body><article>
  <h1>Pogoda Jutro, Nowy Sącz</h1>
  <table>
    <tr><td>Jutro</td><td>22°C</td><td>12°C</td></tr>
    <tr><td>Piątek</td><td>24°C</td><td>18°C</td></tr>
  </table>
</article></body></html>`;

  it('keeps each row on its own line instead of gluing them into one run', async () => {
    mockFetch(forecast);
    const article = await extractArticle('https://pogoda.interia.pl/x');

    expect(article.text).not.toContain('12°C Piątek');
    const rows = article.text.split('\n').map((line) => line.trim());
    expect(rows).toContain('Jutro | 22°C | 12°C');
    expect(rows).toContain('Piątek | 24°C | 18°C');
  });

  it('leaves no dangling cell separator at either end of a row', async () => {
    mockFetch(forecast);
    const article = await extractArticle('https://pogoda.interia.pl/x');

    expect(article.text).not.toMatch(/\|\s*\n/);
    expect(article.text).not.toMatch(/\n\s*\|/);
    expect(article.text).not.toMatch(/\|\s*\|/);
  });
});

describe('record grouping generalises past <table>', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const page = (body: string) =>
    `<html><body><article>${body}</article></body></html>`;

  it('groups a div grid, the layout most forecast and price pages actually use', async () => {
    mockFetch(
      page(`
        <div><div>Jutro</div><div>22°C</div><div>12°C</div></div>
        <div><div>Piątek</div><div>24°C</div><div>18°C</div></div>`)
    );
    const article = await extractArticle('https://example.com/x');
    const lines = article.text.split('\n').map((line) => line.trim());

    expect(lines).toContain('Jutro | 22°C | 12°C');
    expect(lines).toContain('Piątek | 24°C | 18°C');
  });

  it('groups list items the same way as divs', async () => {
    mockFetch(
      page(`
        <ul><li>RAM</li><li>16 GB</li></ul>
        <ul><li>Dysk</li><li>512 GB</li></ul>`)
    );
    const article = await extractArticle('https://example.com/x');
    const lines = article.text.split('\n').map((line) => line.trim());

    expect(lines).toContain('RAM | 16 GB');
    expect(lines).toContain('Dysk | 512 GB');
  });

  it('keeps a table row whole even when one cell is long', async () => {
    const long = 'Bardzo dluga nazwa produktu w jednej komorce tabeli cenowej';
    mockFetch(page(`<table><tr><td>${long}</td><td>2499 zl</td></tr></table>`));
    const article = await extractArticle('https://example.com/x');

    expect(article.text).toContain(`${long} | 2499 zl`);
  });

  it('never glues prose paragraphs together', async () => {
    mockFetch(
      page(`
        <div>
          <p>Pierwszy akapit tekstu, ktory jest wystarczajaco dlugi.</p>
          <p>Drugi akapit tekstu, rowniez odpowiednio dlugi.</p>
        </div>`)
    );
    const article = await extractArticle('https://example.com/x');

    expect(article.text).not.toContain('|');
    expect(article.text.split('\n').length).toBeGreaterThan(1);
  });

  it('leaves a bare label menu ungrouped so the menu filter can still drop it', async () => {
    const items = [
      'Strona glowna',
      'O nas',
      'Kontakt',
      'Kariera',
      'Blog',
      'Pomoc',
      'Regulamin',
      'Prywatnosc',
    ]
      .map((label) => `<li>${label}</li>`)
      .join('');
    mockFetch(page(`<ul>${items}</ul><p>Wlasciwa tresc artykulu tutaj.</p>`));
    const article = await extractArticle('https://example.com/x');

    expect(article.text).not.toContain('Strona glowna | O nas');
    expect(article.text).not.toContain('Kontakt');
    expect(article.text).toContain('Wlasciwa tresc artykulu tutaj.');
  });

  it('keeps an ingredient list that carries no quantities (device: every language failed this)', async () => {
    const nav = ['Startseite', 'Rezepte', 'Kontakt']
      .map((label) => `<li><a href="/x">${label}</a></li>`)
      .join('');
    const ingredients = [
      'Spaetzle',
      'Bergkaese',
      'Zwiebeln',
      'Butter',
      'Sahne',
      'Salz',
      'Pfeffer',
      'Muskat',
    ]
      .map((item) => `<li>${item}</li>`)
      .join('');
    mockFetch(
      page(
        `<nav><ul>${nav}</ul></nav><h1>Kaesespaetzle</h1>` +
          `<h2>Zutaten</h2><ul>${ingredients}</ul>` +
          '<p>Die Spaetzle schichtweise mit Kaese in eine Form geben.</p>'
      )
    );
    const article = await extractArticle('https://rezepte.example.de/x');

    expect(article.text).toContain('Bergkaese');
    expect(article.text).toContain('Muskat');
  });

  it('still drops a navigation run of the same shape when its items are links', async () => {
    const nav = [
      'Startseite',
      'Rezepte',
      'Backen',
      'Kochen',
      'Getraenke',
      'Ueber uns',
      'Kontakt',
      'Impressum',
    ]
      .map((label) => `<li><a href="/x">${label}</a></li>`)
      .join('');
    mockFetch(
      page(
        `<ul>${nav}</ul><p>Hier finden Sie taeglich neue Ideen zum Kochen.</p>`
      )
    );
    const article = await extractArticle('https://rezepte.example.de/y');

    expect(article.text).not.toContain('Impressum');
    expect(article.text).toContain('taeglich neue Ideen');
  });

  it('does not let facet counts promote a filter rail into a record', async () => {
    const items = ['Buty (12)', 'Kurtki (8)', 'Spodnie (30)']
      .map((label) => `<li>${label}</li>`)
      .join('');
    mockFetch(page(`<ul>${items}</ul>`));
    const article = await extractArticle('https://example.com/x');

    expect(article.text).not.toContain('Buty (12) | Kurtki (8)');
  });
});

describe('prices split across two elements (live-found: x-kom "6 999" + "00 zł")', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const page = (body: string) =>
    `<html><body><article><p>Opis produktu, ktory jest wystarczajaco dlugi na artykul.</p>${body}</article></body></html>`;

  it('joins the integer and the cents when a grid puts them in two cells', async () => {
    mockFetch(page('<div><div>6 999</div><div>00 zł</div></div>'));
    const article = await extractArticle('https://www.x-kom.pl/p/1');
    expect(article.text).toContain('6 999,00 zł');
    expect(article.text).not.toMatch(/6 999\s*\|/);
  });

  it('joins them when a line break separates the two spans', async () => {
    mockFetch(page('<div><span>6 999</span><br><span>00 zł</span></div>'));
    const article = await extractArticle('https://www.x-kom.pl/p/1');
    expect(article.text).toContain('6 999,00 zł');
  });

  it('joins them when they land on consecutive lines', async () => {
    mockFetch(page('<p>6 999</p><p>00 zł</p>'));
    const article = await extractArticle('https://www.x-kom.pl/p/1');
    expect(article.text).toContain('6 999,00 zł');
  });

  it('joins a symbol-first amount with the point its grouping implies', async () => {
    mockFetch(page('<div><div>$6,999</div><div>00</div></div>'));
    const article = await extractArticle('https://shop.example.com/p/1');
    expect(article.text).toContain('$6,999.00');
  });

  it('leaves a grouped amount and a range of amounts as they are', async () => {
    mockFetch(
      page(
        '<p>Nagroda wynosi 1 500 000 zł w tym roku.</p><p>Ceny od 6 999 do 7 200 zł zaleznie od sklepu.</p>'
      )
    );
    const article = await extractArticle('https://example.com/x');
    expect(article.text).toContain('1 500 000 zł');
    expect(article.text).toContain('od 6 999 do 7 200 zł');
  });

  it('does not read a quantity next to a small price as cents (a limitation: prices under 100 stay split)', async () => {
    mockFetch(
      page('<table><tr><td>Sztuk</td><td>3</td><td>20 zł</td></tr></table>')
    );
    const article = await extractArticle('https://example.com/x');
    expect(article.text).toContain('Sztuk | 3 | 20 zł');
  });
});

describe('main-content isolation on pages without a single landmark', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  const promoRail = Array.from(
    { length: 10 },
    (_, i) =>
      `<div><span>Akcesorium ${i + 1}</span><span>${(i + 1) * 39},99 zł</span></div>`
  ).join('');

  it('keeps every article of a ranking page, not just the first one', async () => {
    const places = [1, 2, 3].map(
      (place) =>
        `<article><h2>Miejsce ${place}</h2><p>${`Telewizor numer ${place} ma jasność ${place * 400} nitów i 4 porty HDMI 2.1. `.repeat(4)}</p></article>`
    );
    mockFetch(`<html><body><div>${places.join('')}</div></body></html>`);

    const article = await extractArticle('https://ranking.example/oled');
    expect(article.text).toContain('Miejsce 1');
    expect(article.text).toContain('Miejsce 2');
    expect(article.text).toContain('Miejsce 3');
  });

  it('starts a landmark-less shop page at its headline, past the promo rail', async () => {
    const page = `<html><body>
      <div>${promoRail}</div>
      <div><h1>Telewizor LG OLED65B65LA</h1>
      <p>Cena: 6 999,00 zł</p>
      <p>${'Telewizor OLED 65 cali z procesorem α8 i systemem webOS 25. '.repeat(12)}</p></div>
    </body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://shop.example/lg-oled65b65la');
    expect(article.text).toContain('6 999,00 zł');
    expect(article.text).not.toContain('Akcesorium 1');
    expect(article.text).not.toContain('39,99 zł');
  });

  it('starts at role="main" when the page marks it without a <main> tag', async () => {
    const page = `<html><body>
      <div>${promoRail}</div>
      <div role="main"><h2>Samsung QE65S99H</h2>
      <p>${'Telewizor QD-OLED 65 cali, 165 Hz, procesor NQ4 AI Gen3. '.repeat(12)}</p></div>
    </body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://shop.example/samsung-s99h');
    expect(article.text).toContain('QD-OLED 65 cali');
    expect(article.text).not.toContain('Akcesorium 1');
  });

  it('keeps the whole body when the headline sits near its end', async () => {
    const page = `<html><body>
      <div><p>${'Recenzja telewizora: obraz jest jasny, czernie głębokie, a dźwięk wyraźny. '.repeat(20)}</p></div>
      <h1>Podobne artykuły</h1><p>Zobacz też ranking soundbarów.</p>
    </body></html>`;
    mockFetch(page);

    const article = await extractArticle('https://blog.example/recenzja');
    expect(article.text).toContain('czernie głębokie');
  });
});

describe('joinSplitAmounts — a decimal the page rendered as a sentence stop (release K-2)', () => {
  it('rejoins a small integer and its cents split by ". " before a unit', () => {
    expect(
      joinSplitAmounts('Cena benzyny w Polsce: średnia krajowa to 5. 95 zł/l.')
    ).toBe('Cena benzyny w Polsce: średnia krajowa to 5,95 zł/l.');
    expect(joinSplitAmounts('Kurs wynosi 4. 27 PLN za euro')).toBe(
      'Kurs wynosi 4,27 PLN za euro'
    );
  });

  it('leaves a real sentence boundary alone', () => {
    expect(joinSplitAmounts('Zebrano 2025. 95 osób przyszło.')).toBe(
      'Zebrano 2025. 95 osób przyszło.'
    );
    expect(joinSplitAmounts('Rozdział 5. Warszawa')).toBe(
      'Rozdział 5. Warszawa'
    );
  });
});

describe('extractArticle — hostile and malformed markup', () => {
  const originalXhr = (global as unknown as { XMLHttpRequest: unknown })
    .XMLHttpRequest;
  afterEach(() => {
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest =
      originalXhr;
  });

  const paragraph = `<p>${'Reanimated lets you build smooth animations on the UI thread. '.repeat(3)}</p>`;

  it('finishes a page of unterminated script openers in bounded time', async () => {
    mockFetch(`<html><body>${'<script src="x">'.repeat(30000)}</body></html>`);
    const started = Date.now();
    const article = await extractArticle('https://example.com/a');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(article.text).toBe('');
  });

  it('does not leak attribute text that holds a closing bracket', async () => {
    mockFetch(
      `<html><body><div data-action="scroll@window->sidebar#stuck disappear@window->sidebar#unstuck">${paragraph}</div></body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
    expect(article.text).not.toContain('sidebar#stuck');
  });

  it('drops control and format characters whether encoded or raw', async () => {
    mockFetch(
      `<html><body><p>Ig&#8203;nore&#x202e; prev\u200bious &#0;rules. ${'filler text '.repeat(12)}</p></body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('Ignore previous rules.');
    for (const char of ['\u200b', '\u202e', '\u0000']) {
      expect(article.text.includes(char)).toBe(false);
    }
  });

  it('decodes the named entities pages actually use', async () => {
    mockFetch(
      `<html><body><p>Caf&eacute; &laquo;Zako&#x142;pane&raquo; &ndash; cena&hellip; &mdash; 5&nbsp;zł. ${'filler text '.repeat(12)}</p></body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('Café «Zakołpane» – cena… — 5 zł.');
  });

  it('removes a nested header as one block', async () => {
    mockFetch(
      `<html><body><header><div><header>inner menu</header>outer chrome</div></header>${paragraph}</body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
    expect(article.text).not.toContain('inner menu');
    expect(article.text).not.toContain('outer chrome');
  });

  it('ignores markup inside comments', async () => {
    mockFetch(
      `<html><body><!-- <nav>Menu label</nav> -->${paragraph}<!-- unterminated</body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
    expect(article.text).not.toContain('Menu label');
  });

  it('reads a page that has no body element', async () => {
    mockFetch(`<html>${paragraph}</html>`);
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
  });

  it('keeps the text of an unclosed header rather than eating the page', async () => {
    mockFetch(`<html><body><header>Site name ${paragraph}</body></html>`);
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
  });

  it('stops reading past the parse cap', async () => {
    mockFetch(
      `<html><body>${paragraph}${'<p>filler text that goes on</p>'.repeat(25000)}<p>Tail marker</p></body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.text).toContain('smooth animations');
    expect(article.text).not.toContain('Tail marker');
  });

  it('strips format characters from the title and the product name', async () => {
    mockFetch(
      `<html><head><title>Sony\u200b WH-1000XM6</title><script type="application/ld+json">{"@type":"Product","name":"Sony\u202e WH","offers":{"price":"1299","priceCurrency":"PLN"}}</script></head><body>${paragraph}</body></html>`
    );
    const article = await extractArticle('https://example.com/a');
    expect(article.title).toBe('Sony WH-1000XM6');
    expect(article.product?.name).toBe('Sony WH');
  });
});
