import * as fs from 'fs';
import { embeddedOpeningHours } from '../utils/web/agent/embeddedHours';

describe('embeddedOpeningHours', () => {
  it('reads a weekly schedule escaped inside a Next.js payload', () => {
    const html = `<script>self.__next_f.push([1,"{\\"openingHours\\":{\\"weekly\\":{\\"monday\\":{\\"open\\":\\"00:00\\",\\"close\\":\\"00:00\\",\\"closed\\":true},\\"tuesday\\":{\\"open\\":\\"10:00\\",\\"close\\":\\"18:00\\",\\"closed\\":false}}}}"])</script>`;
    expect(embeddedOpeningHours(html)).toBe(
      "Opening hours stated in the page's data: Monday: closed; Tuesday: 10:00–18:00"
    );
  });

  it('reads a schema.org OpeningHoursSpecification', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@type': 'Museum',
      'openingHoursSpecification': [
        {
          '@type': 'OpeningHoursSpecification',
          'dayOfWeek': [
            'https://schema.org/Saturday',
            'https://schema.org/Sunday',
          ],
          'opens': '10:00',
          'closes': '20:00',
        },
      ],
    })}</script>`;
    expect(embeddedOpeningHours(html)).toBe(
      "Opening hours stated in the page's data: Saturday, Sunday: 10:00–20:00"
    );
  });

  it('reads a schema.org openingHours string and ignores labels without hours', () => {
    const html = `{"opening_hours_title":"Godziny otwarcia"} {"openingHours":"Mo-Fr 09:00-17:00"}`;
    expect(embeddedOpeningHours(html)).toBe(
      "Opening hours stated in the page's data: Mo-Fr 09:00-17:00"
    );
  });

  it('returns nothing for a page without hours', () => {
    expect(embeddedOpeningHours('<html><body>Hello</body></html>')).toBeNull();
  });
});
