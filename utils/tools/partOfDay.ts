export interface PartOfDay {
  name: string;
  fromHour: number;
  toHour: number;
}

const MORNING: PartOfDay = { name: 'in the morning', fromHour: 5, toHour: 12 };
const AFTERNOON: PartOfDay = {
  name: 'in the afternoon',
  fromHour: 12,
  toHour: 18,
};
const EVENING: PartOfDay = { name: 'in the evening', fromHour: 17, toHour: 24 };
const NIGHT: PartOfDay = { name: 'at night', fromHour: 20, toHour: 24 };

const PART_WORDS: [string, PartOfDay][] = [
  ['przed południem', MORNING],
  ['przed poludniem', MORNING],
  ['rano', MORNING],
  ['rankiem', MORNING],
  ['in the morning', MORNING],
  ['this morning', MORNING],
  ['morning', MORNING],
  ['vormittags', MORNING],
  ['vormittag', MORNING],
  ['morgens', MORNING],
  ['por la mañana', MORNING],
  ['por la manana', MORNING],
  ['सुबह', MORNING],
  ['po południu', AFTERNOON],
  ['po poludniu', AFTERNOON],
  ['popołudniu', AFTERNOON],
  ['popoludniu', AFTERNOON],
  ['in the afternoon', AFTERNOON],
  ['this afternoon', AFTERNOON],
  ['afternoon', AFTERNOON],
  ['nachmittags', AFTERNOON],
  ['nachmittag', AFTERNOON],
  ['por la tarde', AFTERNOON],
  ['दोपहर', AFTERNOON],
  ['wieczorem', EVENING],
  ['wieczór', EVENING],
  ['wieczor', EVENING],
  ['in the evening', EVENING],
  ['this evening', EVENING],
  ['evening', EVENING],
  ['tonight', EVENING],
  ['abends', EVENING],
  ['abend', EVENING],
  ['por la noche', EVENING],
  ['शाम', EVENING],
  ['w nocy', NIGHT],
  ['at night', NIGHT],
  ['nachts', NIGHT],
  ['रात', NIGHT],
];

const ESCAPE = /[.*+?^${}()|[\]\\]/g;
const LINKING_WORDS = /(?:^|\s)(?:w|we|na|o|um|am|at|on|in|por|de|को|में)$/u;

const partPattern = (words: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{M}])${words.replace(ESCAPE, '\\$&')}(?![\\p{L}\\p{M}])`,
    'u'
  );

const PART_PATTERNS = PART_WORDS.map(
  ([words, part]) => [partPattern(words), part] as const
);

export const partOfDayIn = (
  text: string
): { part: PartOfDay | null; rest: string } => {
  const lower = text.toLowerCase();
  for (const [pattern, part] of PART_PATTERNS) {
    if (!pattern.test(lower)) continue;
    const rest = lower
      .replace(pattern, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(LINKING_WORDS, '')
      .trim();
    return { part, rest };
  }
  return { part: null, rest: text.trim() };
};

export const startsInPartOfDay = (start: Date, part: PartOfDay): boolean =>
  start.getHours() >= part.fromHour && start.getHours() < part.toHour;
