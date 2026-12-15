const HOURS_KEY =
  /"(?:openingHours|opening_hours|openingHoursSpecification)"\s*:\s*/g;
const SCAN_MAX_CHARS = 3_000_000;
const VALUE_MAX_CHARS = 6000;
const DAY_LINES_MAX = 14;

const DAY_NAMES: Record<string, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
  mo: 'Monday',
  tu: 'Tuesday',
  we: 'Wednesday',
  th: 'Thursday',
  fr: 'Friday',
  sa: 'Saturday',
  su: 'Sunday',
};

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const dayName = (raw: string): string | null => {
  const key = raw
    .replace(/^https?:\/\/schema\.org\//i, '')
    .trim()
    .toLowerCase();
  return DAY_NAMES[key] ?? null;
};

const balancedValue = (text: string, start: number): string | null => {
  const open = text[start];
  if (open === '"') {
    const end = text.indexOf('"', start + 1);
    return end === -1 ? null : text.slice(start, end + 1);
  }
  const close = open === '{' ? '}' : open === '[' ? ']' : null;
  if (!close) return null;
  let depth = 0;
  let inString = false;
  const limit = Math.min(text.length, start + VALUE_MAX_CHARS);
  for (let at = start; at < limit; at += 1) {
    const char = text[at];
    if (inString) {
      if (char === '\\') at += 1;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return text.slice(start, at + 1);
    }
  }
  return null;
};

const spanOf = (entry: Json): string => {
  if (entry.closed === true || entry.isClosed === true) return 'closed';
  const opens = str(entry.open) || str(entry.opens) || str(entry.from);
  const closes = str(entry.close) || str(entry.closes) || str(entry.to);
  return opens && closes ? `${opens}–${closes}` : '';
};

const linesOf = (value: unknown, out: string[], nested = false): void => {
  if (out.length >= DAY_LINES_MAX) return;
  if (typeof value === 'string') {
    if (!nested && /\d/.test(value)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => linesOf(item, out, nested));
    return;
  }
  if (!isRecord(value)) return;
  const dated = str(value.date) || str(value.day);
  const datedSpan = spanOf(value);
  if (dated && datedSpan && !dayName(dated)) {
    out.push(`${dated}: ${datedSpan}`);
    return;
  }
  const days = ([] as unknown[]).concat(value.dayOfWeek ?? []);
  const span = spanOf(value);
  if (days.length > 0 && span) {
    const names = days.map((day) => dayName(str(day))).filter(Boolean);
    if (names.length) out.push(`${names.join(', ')}: ${span}`);
    return;
  }
  for (const [key, inner] of Object.entries(value)) {
    const day = dayName(key);
    if (day && isRecord(inner)) {
      const daySpan = spanOf(inner);
      if (daySpan) out.push(`${day}: ${daySpan}`);
    } else {
      linesOf(inner, out, true);
    }
  }
};

export const embeddedOpeningHours = (html: string): string | null => {
  const text = html.slice(0, SCAN_MAX_CHARS).replace(/\\"/g, '"');
  for (const match of text.matchAll(HOURS_KEY)) {
    const raw = balancedValue(text, match.index! + match[0].length);
    if (!raw) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }
    const lines: string[] = [];
    linesOf(parsed, lines);
    if (lines.length > 0) {
      return `Opening hours stated in the page's data: ${[...new Set(lines)].join('; ')}`;
    }
  }
  return null;
};
