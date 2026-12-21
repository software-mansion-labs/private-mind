import {
  convertUnits,
  isKnownUnit,
  parseQuantity,
} from '../utils/tools/unitConversion';

const valueOf = (value: number, from: string, to: string) => {
  const result = convertUnits(value, from, to);
  return result.ok ? result.value : result.error;
};

describe('convertUnits', () => {
  it.each([
    [10, 'km', 'miles', 6.21371],
    [26.2, 'mi', 'km', 42.1648],
    [180, 'cm', 'ft', 5.90551],
    [70, 'kg', 'lb', 154.324],
    [12, 'ounces', 'g', 340.194],
    [2, 'cups', 'ml', 473.176],
    [1, 'gallon', 'l', 3.78541],
    [100, 'km/h', 'mph', 62.1371],
    [1, 'acre', 'm2', 4046.86],
    [2, 'hours', 'minutes', 120],
    [1.5, 'GB', 'MB', 1536],
    [500, 'kcal', 'kJ', 2092],
    [5, 'kilometrów', 'mil', 3.10686],
    [3, 'funty', 'kg', 1.36078],
  ])('%s %s = %s %s', (value, from, to, expected) => {
    expect(valueOf(value, from, to)).toBe(expected);
  });

  it.each([
    [100, 'C', 'F', 212],
    [98.6, 'fahrenheit', 'celsius', 37],
    [0, 'K', '°C', -273.15],
    [20, 'degrees celsius', 'kelvin', 293.15],
  ])('%s %s = %s %s', (value, from, to, expected) => {
    expect(valueOf(value, from, to)).toBe(expected);
  });

  it('labels the units it converted between', () => {
    expect(convertUnits(1, 'kilometres', 'miles')).toMatchObject({
      from: 'km',
      to: 'mi',
    });
  });

  it('refuses to mix dimensions', () => {
    expect(valueOf(1, 'kg', 'km')).toBe(
      'cannot convert mass (kg) to length (km)'
    );
  });

  it('names a unit it does not know', () => {
    expect(valueOf(1, 'parsec', 'km')).toBe('unknown unit "parsec"');
  });

  it('reads a quantity written with a decimal comma or spaces', () => {
    expect(parseQuantity('1 250,5')).toBe(1250.5);
    expect(parseQuantity('ten')).toBeUndefined();
  });

  it('tells known units from currencies', () => {
    expect(isKnownUnit('miles')).toBe(true);
    expect(isKnownUnit('EUR')).toBe(false);
  });
});
