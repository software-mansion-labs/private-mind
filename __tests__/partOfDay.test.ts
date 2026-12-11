import { partOfDayIn, startsInPartOfDay } from '../utils/tools/partOfDay';

describe('partOfDayIn', () => {
  it.each([
    ['jutro po południu', 'in the afternoon', 'jutro'],
    ['jutro po poludniu', 'in the afternoon', 'jutro'],
    ['tomorrow morning', 'in the morning', 'tomorrow'],
    ['in the afternoon on Friday', 'in the afternoon', 'on friday'],
    ['w piątek wieczorem', 'in the evening', 'w piątek'],
    ['jutro w nocy', 'at night', 'jutro'],
    ['morgen nachmittag', 'in the afternoon', 'morgen'],
    ['mañana por la tarde', 'in the afternoon', 'mañana'],
    ['कल शाम को', 'in the evening', 'कल'],
    ['tonight', 'in the evening', ''],
  ])('reads %j as %s on %j', (text, part, rest) => {
    expect(partOfDayIn(text)).toEqual({
      part: expect.objectContaining({ name: part }),
      rest,
    });
  });

  it.each(['jutro', 'mañana', 'morgen', 'Friday 16:00'])(
    'finds no part of the day in %j',
    (text) => {
      expect(partOfDayIn(text)).toEqual({ part: null, rest: text });
    }
  );
});

describe('startsInPartOfDay', () => {
  const afternoon = partOfDayIn('afternoon').part!;

  it.each([
    [12, true],
    [16, true],
    [17, true],
    [18, false],
    [11, false],
  ])('places a %i:00 start in the afternoon: %s', (hour, inside) => {
    expect(startsInPartOfDay(new Date(2026, 11, 4, hour), afternoon)).toBe(
      inside
    );
  });
});
