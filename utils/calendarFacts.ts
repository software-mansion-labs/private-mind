import { localISO } from './todayISO';

const REFERENCE_LOCALE = 'en-GB';
const WEEKDAY_SPAN_DAYS = 7;
const SATURDAY = 6;
const SUNDAY = 0;
const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
};

const addDays = (date: Date, days: number): Date => {
  const next = new Date(date);
  next.setDate(date.getDate() + days);
  return next;
};

const format = (
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions
): string => {
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return '';
  }
};

const RAW_TEMPORAL_STEMS = (
  'dzis jutr pojutrz wczoraj przedwczoraj teraz obecn aktualn kiedy dat dzien dnia dni tydzien tygodn weekend rok temu ' +
  'poniedzial wtor srod czwart piat sobot niedziel ' +
  'today tomorrow yesterday now current latest when day week tonight year ago ' +
  'monday tuesday wednesday thursday friday saturday sunday ' +
  'heute morgen gestern jetzt aktuell wann jahr montag dienstag mittwoch donnerstag freitag samstag sonntag ' +
  'aujourd demain hier maintenant actuel quand ' +
  'hoy manana ayer ahora actualmente cuando fecha ' +
  'hoje amanha ontem agora atualmente ' +
  'oggi domani ieri adesso quando ' +
  'dnes zitra vcera kdy ' +
  'сегодня завтра вчера сейчас когда дата сьогодні вчора зараз коли ' +
  'आज कल अभी कब तारीख सप्ताह साल वर्ष ' +
  'آج کل ابھی کب تاریخ ہفتہ سال ' +
  'اليوم غدا أمس امس الآن الان متى تاريخ أسبوع اسبوع ' +
  'امروز فردا دیروز اکنون تاریخ هفته'
).split(' ');

const HAN_TEMPORAL = [
  '今天',
  '明天',
  '昨天',
  '现在',
  '現在',
  '当前',
  '當前',
  '最新',
  '日期',
  '星期',
  '几号',
  '幾號',
  '周末',
];

const TEMPORAL_TAIL_MAX = 3;

let temporalStems: string[] | null = null;

const isTemporalToken = (token: string): boolean => {
  temporalStems ??= RAW_TEMPORAL_STEMS.map(foldTemporal);
  return temporalStems.some(
    (stem) =>
      token.startsWith(stem) && token.length - stem.length <= TEMPORAL_TAIL_MAX
  );
};

const YEAR = /\b20\d\d\b/;

const foldTemporal = (text: string): string => {
  const lower = text.toLowerCase();
  try {
    return lower.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  } catch {
    return lower.replace(/ł/g, 'l');
  }
};

const shortScriptToken = /[\p{Script=Arabic}\p{Script=Devanagari}]/u;
const isTokenLongEnough = (token: string): boolean =>
  token.length >= 3 || (token.length === 2 && shortScriptToken.test(token));

export const mentionsTime = (question: string): boolean => {
  if (YEAR.test(question)) return true;
  if (HAN_TEMPORAL.some((word) => question.includes(word))) return true;
  const folded = foldTemporal(question);
  return folded
    .split(/[^\p{L}\p{M}\p{N}']+/u)
    .filter(isTokenLongEnough)
    .some(isTemporalToken);
};

const RAW_OTHER_DAY_STEMS = (
  'jutr pojutrz wczoraj przedwczoraj weekend ' +
  'poniedzial wtor srod czwart piat sobot niedziel ' +
  'tomorrow yesterday tonight ' +
  'monday tuesday wednesday thursday friday saturday sunday ' +
  'morgen gestern montag dienstag mittwoch donnerstag freitag samstag sonntag ' +
  'demain hier lundi mardi mercredi jeudi vendredi samedi dimanche ' +
  'manana ayer lunes martes miercoles jueves viernes sabado domingo ' +
  'amanha ontem domani ieri zitra vcera ' +
  'завтра вчера завтрашн вчора ' +
  'कल फردا دیروز غدا امس'
).split(' ');

const OTHER_DAY_HAN = ['明天', '昨天', '後天', '后天', '周末'];

let otherDayStems: string[] | null = null;

const isOtherDayToken = (token: string): boolean => {
  otherDayStems ??= RAW_OTHER_DAY_STEMS.map(foldTemporal);
  return otherDayStems.some(
    (stem) =>
      token.startsWith(stem) && token.length - stem.length <= TEMPORAL_TAIL_MAX
  );
};

export const namesAnotherDay = (question: string): boolean => {
  if (OTHER_DAY_HAN.some((word) => question.includes(word))) return true;
  return foldTemporal(question)
    .split(/[^\p{L}\p{M}\p{N}']+/u)
    .filter(isTokenLongEnough)
    .some(isOtherDayToken);
};

const fullDate = (date: Date): string => {
  const long = format(date, REFERENCE_LOCALE, FULL_DATE);
  return long ? `${long} (${localISO(date)})` : localISO(date);
};

const dateLine = (label: string, date: Date): string =>
  `${label}: ${fullDate(date)}`;

export const todayFact = (
  now: Date = new Date(),
  languageCode?: string
): string => {
  const line = dateLine('Today', now);
  if (!languageCode || languageCode === 'en') return line;
  const localWeekday = format(now, languageCode, { weekday: 'long' });
  return localWeekday
    ? `${line}, in the question's language: ${localWeekday}`
    : line;
};

const yearEarlier = (date: Date): Date => {
  const earlier = new Date(date);
  earlier.setFullYear(date.getFullYear() - 1);
  return earlier;
};

const thisWeekendSaturday = (now: Date): Date =>
  now.getDay() === SUNDAY
    ? addDays(now, -1)
    : addDays(now, SATURDAY - now.getDay());

const weekendLine = (now: Date): string => {
  const saturday = thisWeekendSaturday(now);
  const sunday = addDays(saturday, 1);
  return `This weekend: ${fullDate(saturday)} to ${fullDate(sunday)}`;
};

export const calendarFacts = (
  sourceLanguage?: string,
  now: Date = new Date()
): string => {
  const lines = [
    dateLine('Today', now),
    dateLine('Tomorrow', addDays(now, 1)),
    weekendLine(now),
    dateLine('A year ago', yearEarlier(now)),
  ];

  if (!sourceLanguage) return lines.join('\n');

  const days: string[] = [];
  for (let offset = 0; offset < WEEKDAY_SPAN_DAYS; offset += 1) {
    const date = addDays(now, offset);
    const name = format(date, sourceLanguage, { weekday: 'long' });
    if (!name) return lines.join('\n');
    days.push(`${name} = ${localISO(date)}`);
  }
  lines.push(`Weekday names used by the pages: ${days.join(', ')}`);
  return lines.join('\n');
};
