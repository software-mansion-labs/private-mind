import { extractPageLinks } from '../utils/web/url/extractArticle';
import { WEB_PAGE_LINKS_MAX } from '../constants/web';

const page = 'https://verde.example/restaurant/';

describe('extractPageLinks', () => {
  it('resolves relative links against the page and keeps their text', () => {
    const html =
      '<a href="/menu">Menu</a><a href="gallery">Photos &amp; more</a>';
    expect(extractPageLinks(html, page)).toEqual([
      { url: 'https://verde.example/menu', text: 'Menu' },
      {
        url: 'https://verde.example/restaurant/gallery',
        text: 'Photos & more',
      },
    ]);
  });

  it('labels an icon link by aria-label, then title, then image alt', () => {
    const html = [
      '<a href="/a" aria-label="Our menu"><svg></svg></a>',
      '<a href="/b" title="Opening hours"><svg></svg></a>',
      '<a href="/c"><img src="x.png" alt="Price list"></a>',
    ].join('');
    expect(extractPageLinks(html, page).map((link) => link.text)).toEqual([
      'Our menu',
      'Opening hours',
      'Price list',
    ]);
  });

  it('drops links with no label, fragments, mailto and the page itself', () => {
    const html = [
      '<a href="/x"></a>',
      '<a href="#top">Top</a>',
      '<a href="mailto:a@verde.example">Mail</a>',
      '<a href="https://verde.example/restaurant/#about">Self</a>',
    ].join('');
    expect(extractPageLinks(html, page)).toEqual([]);
  });

  it('keeps the first label of a link that appears twice', () => {
    const html = '<a href="/menu">Menu</a><a href="/menu">Full menu</a>';
    expect(extractPageLinks(html, page)).toEqual([
      { url: 'https://verde.example/menu', text: 'Menu' },
    ]);
  });

  it('cuts a long label and caps the number of links', () => {
    const long = 'x'.repeat(300);
    const many = Array.from(
      { length: WEB_PAGE_LINKS_MAX + 20 },
      (_, n) => `<a href="/p${n}">Page ${n}</a>`
    ).join('');
    expect(
      extractPageLinks(`<a href="/l">${long}</a>`, page)[0]!.text
    ).toHaveLength(80);
    expect(extractPageLinks(many, page)).toHaveLength(WEB_PAGE_LINKS_MAX);
  });
});
