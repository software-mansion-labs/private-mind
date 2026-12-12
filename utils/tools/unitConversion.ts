export type ConversionResult =
  | { ok: true; value: number; from: string; to: string }
  | { ok: false; error: string };

type Dimension =
  | 'length'
  | 'mass'
  | 'volume'
  | 'area'
  | 'speed'
  | 'time'
  | 'data'
  | 'energy'
  | 'temperature';

interface LinearUnit {
  dimension: Exclude<Dimension, 'temperature'>;
  factor: number;
  label: string;
}

type TemperatureScale = 'C' | 'F' | 'K';

const RESULT_SIGNIFICANT_DIGITS = 6;
const KELVIN_OFFSET = 273.15;
const FAHRENHEIT_OFFSET = 32;
const FAHRENHEIT_PER_CELSIUS = 1.8;

const linear = (
  dimension: LinearUnit['dimension'],
  factor: number,
  label: string,
  aliases: string[]
): [string, LinearUnit][] =>
  aliases.map((alias) => [alias, { dimension, factor, label }]);

const LINEAR_UNITS = new Map<string, LinearUnit>([
  ...linear('length', 0.001, 'mm', [
    'mm',
    'millimeter',
    'millimetre',
    'milimetr',
  ]),
  ...linear('length', 0.01, 'cm', [
    'cm',
    'centimeter',
    'centimetre',
    'centymetr',
  ]),
  ...linear('length', 1, 'm', ['m', 'meter', 'metre', 'metr']),
  ...linear('length', 1000, 'km', ['km', 'kilometer', 'kilometre', 'kilometr']),
  ...linear('length', 0.0254, 'in', [
    'in',
    'inch',
    'inches',
    'cale',
    'cali',
    'calach',
  ]),
  ...linear('length', 0.3048, 'ft', [
    'ft',
    'foot',
    'feet',
    'stopa',
    'stopy',
    'stop',
  ]),
  ...linear('length', 0.9144, 'yd', ['yd', 'yard', 'jard']),
  ...linear('length', 1609.344, 'mi', ['mi', 'mile', 'mila', 'mil']),
  ...linear('length', 1852, 'nmi', ['nmi', 'nautical mile', 'mila morska']),
  ...linear('mass', 0.000001, 'mg', ['mg', 'milligram', 'miligram']),
  ...linear('mass', 0.001, 'g', ['g', 'gram', 'gramme']),
  ...linear('mass', 1, 'kg', ['kg', 'kilogram', 'kilo']),
  ...linear('mass', 1000, 't', ['t', 'tonne', 'metric ton', 'tona']),
  ...linear('mass', 0.028349523125, 'oz', ['oz', 'ounce', 'uncja']),
  ...linear('mass', 0.45359237, 'lb', ['lb', 'lbs', 'pound', 'funt']),
  ...linear('mass', 6.35029318, 'st', ['st', 'stone']),
  ...linear('volume', 0.001, 'ml', [
    'ml',
    'milliliter',
    'millilitre',
    'mililitr',
  ]),
  ...linear('volume', 1, 'l', ['l', 'liter', 'litre', 'litr']),
  ...linear('volume', 0.00492892159375, 'tsp', ['tsp', 'teaspoon', 'łyżeczka']),
  ...linear('volume', 0.01478676478125, 'tbsp', [
    'tbsp',
    'tablespoon',
    'łyżka',
  ]),
  ...linear('volume', 0.2365882365, 'cup', ['cup', 'szklanka']),
  ...linear('volume', 0.0295735295625, 'fl oz', ['fl oz', 'fluid ounce']),
  ...linear('volume', 0.473176473, 'pt', ['pt', 'pint']),
  ...linear('volume', 3.785411784, 'gal', ['gal', 'gallon', 'galon']),
  ...linear('area', 1, 'm²', [
    'm2',
    'm²',
    'sq m',
    'square meter',
    'square metre',
  ]),
  ...linear('area', 1_000_000, 'km²', ['km2', 'km²', 'square kilometer']),
  ...linear('area', 0.09290304, 'ft²', [
    'ft2',
    'ft²',
    'sq ft',
    'square foot',
    'square feet',
  ]),
  ...linear('area', 10_000, 'ha', ['ha', 'hectare', 'hektar']),
  ...linear('area', 4046.8564224, 'acre', ['acre', 'akr']),
  ...linear('speed', 1, 'm/s', ['m/s', 'meters per second']),
  ...linear('speed', 1 / 3.6, 'km/h', [
    'km/h',
    'kmh',
    'kph',
    'kilometers per hour',
  ]),
  ...linear('speed', 0.44704, 'mph', ['mph', 'miles per hour']),
  ...linear('speed', 0.514444, 'kn', ['kn', 'knot', 'węzeł']),
  ...linear('time', 1, 's', ['s', 'sec', 'second', 'sekunda']),
  ...linear('time', 60, 'min', ['min', 'minute', 'minuta']),
  ...linear('time', 3600, 'h', ['h', 'hr', 'hour', 'godzina']),
  ...linear('time', 86_400, 'day', ['day', 'dzień', 'doba']),
  ...linear('time', 604_800, 'week', ['week', 'tydzień']),
  ...linear('data', 1, 'B', ['b', 'byte', 'bajt']),
  ...linear('data', 1024, 'KB', ['kb', 'kib', 'kilobyte']),
  ...linear('data', 1024 ** 2, 'MB', ['mb', 'mib', 'megabyte']),
  ...linear('data', 1024 ** 3, 'GB', ['gb', 'gib', 'gigabyte']),
  ...linear('data', 1024 ** 4, 'TB', ['tb', 'tib', 'terabyte']),
  ...linear('energy', 1, 'J', ['j', 'joule', 'dżul']),
  ...linear('energy', 1000, 'kJ', ['kj', 'kilojoule']),
  ...linear('energy', 4.184, 'cal', ['cal', 'calorie', 'kaloria']),
  ...linear('energy', 4184, 'kcal', ['kcal', 'kilocalorie', 'kilokaloria']),
  ...linear('energy', 3_600_000, 'kWh', ['kwh', 'kilowatt hour']),
]);

const TEMPERATURE_ALIASES: Record<string, TemperatureScale> = {
  'c': 'C',
  '°c': 'C',
  'celsius': 'C',
  'degrees celsius': 'C',
  'stopnie': 'C',
  'f': 'F',
  '°f': 'F',
  'fahrenheit': 'F',
  'degrees fahrenheit': 'F',
  'k': 'K',
  'kelvin': 'K',
};

const POLISH_INFLECTIONS = /(ów|ach|ami|om|y|i|e|a|u)$/u;

const candidatesFor = (raw: string): string[] => {
  const base = raw.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\.$/, '');
  return [
    base,
    base.replace(/s$/u, ''),
    base.replace(/es$/u, ''),
    base.replace(POLISH_INFLECTIONS, ''),
    base.replace(/^degrees? /, ''),
  ];
};

const findLinear = (raw: string): LinearUnit | undefined =>
  candidatesFor(raw)
    .map((candidate) => LINEAR_UNITS.get(candidate))
    .find(Boolean);

const findTemperature = (raw: string): TemperatureScale | undefined =>
  candidatesFor(raw)
    .map((candidate) => TEMPERATURE_ALIASES[candidate])
    .find(Boolean);

const toCelsius = (value: number, scale: TemperatureScale): number => {
  if (scale === 'F')
    return (value - FAHRENHEIT_OFFSET) / FAHRENHEIT_PER_CELSIUS;
  if (scale === 'K') return value - KELVIN_OFFSET;
  return value;
};

const fromCelsius = (value: number, scale: TemperatureScale): number => {
  if (scale === 'F') return value * FAHRENHEIT_PER_CELSIUS + FAHRENHEIT_OFFSET;
  if (scale === 'K') return value + KELVIN_OFFSET;
  return value;
};

const rounded = (value: number): number =>
  Number(value.toPrecision(RESULT_SIGNIFICANT_DIGITS));

export const parseQuantity = (raw: string): number | undefined => {
  const cleaned = raw.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
  return Number(cleaned);
};

export const isKnownUnit = (raw: string): boolean =>
  findLinear(raw) !== undefined || findTemperature(raw) !== undefined;

export const convertUnits = (
  value: number,
  fromRaw: string,
  toRaw: string
): ConversionResult => {
  const fromTemperature = findTemperature(fromRaw);
  const toTemperature = findTemperature(toRaw);
  if (fromTemperature && toTemperature) {
    return {
      ok: true,
      value: rounded(
        fromCelsius(toCelsius(value, fromTemperature), toTemperature)
      ),
      from: `°${fromTemperature}`.replace('°K', 'K'),
      to: `°${toTemperature}`.replace('°K', 'K'),
    };
  }
  const from = findLinear(fromRaw);
  const to = findLinear(toRaw);
  if (!from) return { ok: false, error: `unknown unit "${fromRaw}"` };
  if (!to) return { ok: false, error: `unknown unit "${toRaw}"` };
  if (from.dimension !== to.dimension) {
    return {
      ok: false,
      error: `cannot convert ${from.dimension} (${from.label}) to ${to.dimension} (${to.label})`,
    };
  }
  return {
    ok: true,
    value: rounded((value * from.factor) / to.factor),
    from: from.label,
    to: to.label,
  };
};
