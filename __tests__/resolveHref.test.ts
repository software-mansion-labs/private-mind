import { resolveHref } from '../utils/web/url/resolveHref';

const page = 'https://shop.example/men/shoes/index.html?ref=1';

describe('resolveHref', () => {
  it.each([
    ['/menu', 'https://shop.example/menu'],
    ['menu.pdf', 'https://shop.example/men/shoes/menu.pdf'],
    ['./menu', 'https://shop.example/men/shoes/menu'],
    ['../jackets', 'https://shop.example/men/jackets'],
    ['../../about/us', 'https://shop.example/about/us'],
    ['//cdn.example/menu.pdf', 'https://cdn.example/menu.pdf'],
    ['https://other.example/a#top', 'https://other.example/a'],
    ['/menu?lang=pl#food', 'https://shop.example/menu?lang=pl'],
  ])('resolves %s', (href, expected) => {
    expect(resolveHref(href, page)).toBe(expected);
  });

  it.each([
    '',
    '   ',
    '#section',
    'mailto:a@b.example',
    'tel:+48123',
    'javascript:void(0)',
  ])('returns nothing for %p', (href) => {
    expect(resolveHref(href, page)).toBeNull();
  });

  it('returns nothing when the page itself has no http origin', () => {
    expect(resolveHref('/menu', 'file:///cache/page.html')).toBeNull();
  });

  it('does not climb above the site root', () => {
    expect(resolveHref('../../../../x', page)).toBe('https://shop.example/x');
  });
});
