const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const twoDigits = (value: number) => String(value).padStart(2, '0');

export const isoDayOf = (date: Date): string =>
  `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;

export const clockTextOf = (date: Date): string =>
  `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;

export const describeDay = (date: Date): string =>
  `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

const DESCRIBED_DAY = /^(?:([a-z]+),\s*)?(\d{1,2})\s+([a-z]+)\s+(\d{4})$/i;

const indexOfName = (names: string[], name: string) =>
  names.findIndex(
    (candidate) => candidate.toLowerCase() === name.toLowerCase()
  );

export const dayFromDescription = (text: string): Date | null => {
  const match = DESCRIBED_DAY.exec(text.trim());
  if (!match) return null;
  const [, weekday, dayText, monthName, yearText] = match;
  if (weekday && indexOfName(WEEKDAYS, weekday) < 0) return null;
  const month = indexOfName(MONTHS, monthName);
  if (month < 0) return null;
  const day = new Date(Number(yearText), month, Number(dayText));
  return day.getDate() === Number(dayText) ? day : null;
};
