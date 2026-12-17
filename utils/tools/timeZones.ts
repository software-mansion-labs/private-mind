import { foldForMatching } from '../queryTerms';

const PLACES_BY_ZONE: Record<string, string[]> = {
  'UTC': ['utc', 'gmt', 'zulu'],
  'Europe/Warsaw': [
    'warsaw',
    'warszawa',
    'warszawie',
    'warszawy',
    'warschau',
    'poland',
    'polska',
    'polsce',
    'polen',
    'krakow',
    'krakowie',
    'cracow',
    'gdansk',
    'wroclaw',
    'poznan',
    'lodz',
    'वारसॉ',
    'पोलैंड',
    'وارسا',
    'پولینڈ',
  ],
  'Europe/London': [
    'london',
    'londra',
    'londyn',
    'londynie',
    'londynu',
    'uk',
    'united kingdom',
    'england',
    'britain',
    'great britain',
    'anglia',
    'anglii',
    'wielka brytania',
    'grossbritannien',
    'manchester',
    'edinburgh',
    'birmingham',
    'glasgow',
    'bst',
    'लंदन',
    'ब्रिटेन',
    'لندن',
    'برطانیہ',
  ],
  'Europe/Dublin': ['dublin', 'ireland', 'irlandia'],
  'Europe/Lisbon': ['lisbon', 'lizbona', 'lissabon', 'portugal', 'portugalia'],
  'Europe/Madrid': [
    'madrid',
    'madryt',
    'barcelona',
    'spain',
    'hiszpania',
    'hiszpanii',
    'spanien',
  ],
  'Europe/Paris': [
    'paris',
    'paryz',
    'paryzu',
    'france',
    'francja',
    'francji',
    'frankreich',
    'पेरिस',
    'پیرس',
  ],
  'Europe/Brussels': ['brussels', 'bruksela', 'brussel', 'belgium', 'belgia'],
  'Europe/Amsterdam': [
    'amsterdam',
    'netherlands',
    'holland',
    'holandia',
    'niederlande',
  ],
  'Europe/Berlin': [
    'berlin',
    'berlinie',
    'germany',
    'niemcy',
    'niemczech',
    'deutschland',
    'munich',
    'munchen',
    'monachium',
    'frankfurt',
    'hamburg',
    'cologne',
    'koln',
    'stuttgart',
    'dusseldorf',
    'cet',
    'cest',
    'mez',
    'mesz',
    'बर्लिन',
    'जर्मनी',
    'برلن',
    'جرمنی',
  ],
  'Europe/Zurich': [
    'zurich',
    'zurych',
    'geneva',
    'genf',
    'bern',
    'switzerland',
    'szwajcaria',
    'schweiz',
  ],
  'Europe/Vienna': ['vienna', 'wien', 'wieden', 'austria', 'osterreich'],
  'Europe/Rome': [
    'rome',
    'rom',
    'rzym',
    'rzymie',
    'milan',
    'mediolan',
    'mailand',
    'italy',
    'wlochy',
    'wloszech',
    'italien',
  ],
  'Europe/Prague': ['prague', 'praga', 'prag', 'czechia', 'czechy'],
  'Europe/Budapest': ['budapest', 'budapeszt', 'hungary', 'wegry'],
  'Europe/Stockholm': [
    'stockholm',
    'sztokholm',
    'sweden',
    'szwecja',
    'schweden',
  ],
  'Europe/Oslo': ['oslo', 'norway', 'norwegia', 'norwegen'],
  'Europe/Copenhagen': [
    'copenhagen',
    'kopenhaga',
    'kopenhagen',
    'denmark',
    'dania',
  ],
  'Europe/Helsinki': ['helsinki', 'finland', 'finlandia'],
  'Europe/Athens': ['athens', 'ateny', 'athen', 'greece', 'grecja', 'grecji'],
  'Europe/Bucharest': ['bucharest', 'bukareszt', 'romania', 'rumunia'],
  'Europe/Kyiv': [
    'kyiv',
    'kiev',
    'kijow',
    'kijowie',
    'kiew',
    'ukraine',
    'ukraina',
    'lviv',
    'lwow',
  ],
  'Europe/Istanbul': [
    'istanbul',
    'stambul',
    'ankara',
    'turkey',
    'turkiye',
    'turcja',
    'turcji',
    'turkei',
    'इस्तांबुल',
    'استنبول',
    'ترکی',
  ],
  'Europe/Moscow': [
    'moscow',
    'moskwa',
    'moskwie',
    'moskau',
    'saint petersburg',
    'st petersburg',
    'मॉस्को',
    'ماسکو',
  ],
  'Asia/Dubai': [
    'dubai',
    'dubaj',
    'dubaju',
    'abu dhabi',
    'sharjah',
    'uae',
    'emirates',
    'दुबई',
    'यूएई',
    'دبئی',
    'امارات',
  ],
  'Asia/Riyadh': [
    'riyadh',
    'rijad',
    'jeddah',
    'mecca',
    'makkah',
    'medina',
    'saudi arabia',
    'saudi',
    'रियाद',
    'सऊदी',
    'ریاض',
    'جدہ',
    'مکہ',
    'سعودی',
  ],
  'Asia/Qatar': ['doha', 'qatar', 'katar', 'दोहा', 'कतर', 'دوحہ', 'قطر'],
  'Asia/Kuwait': ['kuwait', 'kuwejt', 'कुवैत', 'کویت'],
  'Asia/Tehran': ['tehran', 'teheran', 'iran', 'تہران', 'ایران'],
  'Asia/Jerusalem': ['jerusalem', 'tel aviv', 'israel', 'izrael'],
  'Africa/Cairo': ['cairo', 'kair', 'kairo', 'egypt', 'egipt', 'agypten'],
  'Africa/Lagos': ['lagos', 'abuja', 'nigeria'],
  'Africa/Nairobi': ['nairobi', 'kenya', 'kenia'],
  'Africa/Johannesburg': [
    'johannesburg',
    'cape town',
    'kapsztad',
    'south africa',
    'rpa',
    'sudafrika',
  ],
  'Asia/Karachi': [
    'karachi',
    'lahore',
    'islamabad',
    'rawalpindi',
    'peshawar',
    'faisalabad',
    'pakistan',
    'pkt',
    'कराची',
    'लाहौर',
    'इस्लामाबाद',
    'पाकिस्तान',
    'کراچی',
    'لاہور',
    'اسلام آباد',
    'پاکستان',
  ],
  'Asia/Kolkata': [
    'india',
    'indie',
    'indiach',
    'indien',
    'delhi',
    'new delhi',
    'mumbai',
    'bombay',
    'kolkata',
    'calcutta',
    'chennai',
    'bangalore',
    'bengaluru',
    'hyderabad',
    'pune',
    'ahmedabad',
    'jaipur',
    'lucknow',
    'ist',
    'भारत',
    'दिल्ली',
    'नई दिल्ली',
    'मुंबई',
    'कोलकाता',
    'चेन्नई',
    'बेंगलुरु',
    'हैदराबाद',
    'पुणे',
    'بھارت',
    'انڈیا',
    'دہلی',
    'ممبئی',
  ],
  'Asia/Dhaka': ['dhaka', 'bangladesh', 'ढाका', 'बांग्लादेश', 'ڈھاکہ'],
  'Asia/Kathmandu': ['kathmandu', 'nepal', 'काठमांडू', 'नेपाल'],
  'Asia/Colombo': ['colombo', 'sri lanka'],
  'Asia/Bangkok': ['bangkok', 'thailand', 'tajlandia', 'tajlandii'],
  'Asia/Ho_Chi_Minh': ['ho chi minh', 'hanoi', 'vietnam', 'wietnam'],
  'Asia/Jakarta': ['jakarta', 'dzakarta'],
  'Asia/Singapore': ['singapore', 'singapur', 'सिंगापुर', 'سنگاپور'],
  'Asia/Kuala_Lumpur': ['kuala lumpur', 'malaysia', 'malezja'],
  'Asia/Manila': ['manila', 'philippines', 'filipiny'],
  'Asia/Hong_Kong': ['hong kong', 'hongkong'],
  'Asia/Shanghai': [
    'beijing',
    'pekin',
    'pekinie',
    'peking',
    'shanghai',
    'szanghaj',
    'shenzhen',
    'guangzhou',
    'china',
    'chiny',
    'chinach',
    'बीजिंग',
    'चीन',
    'بیجنگ',
    'چین',
  ],
  'Asia/Taipei': ['taipei', 'taiwan', 'tajwan'],
  'Asia/Seoul': [
    'seoul',
    'seul',
    'seulu',
    'south korea',
    'korea',
    'korei',
    'kst',
  ],
  'Asia/Tokyo': [
    'tokyo',
    'tokio',
    'osaka',
    'kyoto',
    'japan',
    'japonia',
    'japonii',
    'jst',
    'टोक्यो',
    'जापान',
    'ٹوکیو',
    'جاپان',
  ],
  'Australia/Perth': ['perth'],
  'Australia/Adelaide': ['adelaide'],
  'Australia/Brisbane': ['brisbane'],
  'Australia/Sydney': [
    'sydney',
    'melbourne',
    'canberra',
    'australia',
    'australii',
    'australien',
    'सिडनी',
    'ऑस्ट्रेलिया',
    'سڈنی',
    'آسٹریلیا',
  ],
  'Pacific/Auckland': [
    'auckland',
    'wellington',
    'new zealand',
    'nowa zelandia',
    'nowej zelandii',
    'neuseeland',
  ],
  'Pacific/Honolulu': ['honolulu', 'hawaii', 'hawaje', 'hawajach'],
  'America/Anchorage': ['anchorage', 'alaska'],
  'America/Los_Angeles': [
    'los angeles',
    'san francisco',
    'seattle',
    'san diego',
    'las vegas',
    'portland',
    'california',
    'kalifornia',
    'kalifornii',
    'kalifornien',
    'vancouver',
    'pacific time',
    'pst',
    'pdt',
    'लॉस एंजिल्स',
    'कैलिफोर्निया',
    'لاس اینجلس',
    'کیلیفورنیا',
  ],
  'America/Phoenix': ['phoenix', 'arizona'],
  'America/Denver': [
    'denver',
    'salt lake city',
    'colorado',
    'mountain time',
    'mst',
    'mdt',
  ],
  'America/Chicago': [
    'chicago',
    'houston',
    'dallas',
    'austin',
    'texas',
    'teksas',
    'minneapolis',
    'new orleans',
    'central time',
    'cst',
    'cdt',
    'शिकागो',
    'شکاگو',
  ],
  'America/New_York': [
    'new york',
    'nowy jork',
    'nowym jorku',
    'nowego jorku',
    'nyc',
    'washington',
    'waszyngton',
    'boston',
    'miami',
    'atlanta',
    'philadelphia',
    'detroit',
    'florida',
    'floryda',
    'eastern time',
    'est',
    'edt',
    'न्यूयॉर्क',
    'न्यू यॉर्क',
    'वाशिंगटन',
    'نیویارک',
    'نیو یارک',
    'واشنگٹن',
  ],
  'America/Toronto': ['toronto', 'ottawa', 'montreal', 'टोरंटो', 'ٹورنٹو'],
  'America/Mexico_City': [
    'mexico city',
    'mexico',
    'meksyk',
    'meksyku',
    'mexiko',
  ],
  'America/Bogota': ['bogota', 'colombia', 'kolumbia'],
  'America/Lima': ['lima', 'peru'],
  'America/Santiago': ['santiago', 'chile'],
  'America/Argentina/Buenos_Aires': [
    'buenos aires',
    'argentina',
    'argentyna',
    'argentinien',
  ],
  'America/Sao_Paulo': [
    'sao paulo',
    'rio de janeiro',
    'rio',
    'brasilia',
    'brazil',
    'brazylia',
    'brazylii',
    'brasilien',
  ],
};

const ZONE_BY_PLACE = new Map<string, string>(
  Object.entries(PLACES_BY_ZONE).flatMap(([zone, places]) =>
    places.map((place) => [foldForMatching(place), zone] as [string, string])
  )
);

const PLACES_LONGEST_FIRST = [...ZONE_BY_PLACE.keys()].sort(
  (a, b) => b.length - a.length
);

const MIN_PLACE_LENGTH_INSIDE_A_PHRASE = 4;
const LETTER = /[\p{L}\p{M}]/u;
const LATIN_ONLY = /^[a-z ]+$/;

const isShortLatinName = (place: string): boolean =>
  LATIN_ONLY.test(place) && place.length < MIN_PLACE_LENGTH_INSIDE_A_PHRASE;

const standsAlone = (text: string, start: number, length: number): boolean =>
  !LETTER.test(text[start - 1] ?? '') &&
  !LETTER.test(text[start + length] ?? '');

const placeInside = (folded: string): string | undefined =>
  PLACES_LONGEST_FIRST.find((place) => {
    if (isShortLatinName(place)) return false;
    const start = folded.indexOf(place);
    return start !== -1 && standsAlone(folded, start, place.length);
  });

const cleaned = (text: string): string =>
  foldForMatching(text)
    .replace(/[.,;:!?؟()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

interface NamedPlace {
  name: string;
  zone: string;
}

export const placesNamedIn = (text: string): NamedPlace[] => {
  const folded = cleaned(text.replace(/\d/g, ' '));
  const found: (NamedPlace & { start: number; end: number })[] = [];
  PLACES_LONGEST_FIRST.forEach((place) => {
    if (isShortLatinName(place)) return;
    const start = folded.indexOf(place);
    const end = start + place.length;
    if (start === -1 || !standsAlone(folded, start, place.length)) return;
    if (found.some((other) => start < other.end && other.start < end)) return;
    found.push({ name: place, zone: ZONE_BY_PLACE.get(place)!, start, end });
  });
  return found
    .sort((a, b) => a.start - b.start)
    .map(({ name, zone }) => ({ name, zone }));
};

const isKnownZone = (zone: string): boolean => {
  try {
    return Boolean(new Intl.DateTimeFormat('en-US', { timeZone: zone }));
  } catch {
    return false;
  }
};

const IANA_ZONE = /^[A-Za-z]+(?:\/[A-Za-z_+-]+){1,2}$/;

const MIN_FUZZY_LENGTH = 5;
const LETTERS_PER_ALLOWED_TYPO = 3;

const editDistance = (a: string, b: string): number => {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
};

const LATIN_PLACES = PLACES_LONGEST_FIRST.filter(
  (place) => LATIN_ONLY.test(place) && place.length >= MIN_FUZZY_LENGTH
);

const nearestSpelling = (folded: string): string | null => {
  if (!LATIN_ONLY.test(folded) || folded.length < MIN_FUZZY_LENGTH) {
    return null;
  }
  const allowed = Math.floor(folded.length / LETTERS_PER_ALLOWED_TYPO);
  const scored = LATIN_PLACES.filter((place) => place.length === folded.length)
    .map((place) => ({
      place,
      distance: editDistance(folded, place),
    }))
    .filter(({ distance }) => distance <= allowed);
  if (scored.length === 0) return null;
  const best = Math.min(...scored.map(({ distance }) => distance));
  const zones = new Set(
    scored
      .filter(({ distance }) => distance === best)
      .map(({ place }) => ZONE_BY_PLACE.get(place))
  );
  return zones.size === 1
    ? scored.find(({ distance }) => distance === best)!.place
    : null;
};

export const zoneOfPlace = (place: string): string | null => {
  const trimmed = place.trim();
  if (IANA_ZONE.test(trimmed) && isKnownZone(trimmed)) return trimmed;
  const folded = foldForMatching(trimmed)
    .replace(/[.,;:!?()"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const exact = ZONE_BY_PLACE.get(folded);
  if (exact) return exact;
  const inside = placeInside(folded);
  if (inside) return ZONE_BY_PLACE.get(inside) ?? null;
  const near = nearestSpelling(folded);
  return near ? (ZONE_BY_PLACE.get(near) ?? null) : null;
};

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const wallClockIn = (instant: Date, zone: string | null): WallClock => {
  if (zone === null) {
    return {
      year: instant.getFullYear(),
      month: instant.getMonth() + 1,
      day: instant.getDate(),
      hour: instant.getHours(),
      minute: instant.getMinutes(),
    };
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(instant);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? NaN);
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
  };
};

const asUtcMs = (wall: WallClock): number =>
  Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);

const offsetMinutesAt = (instant: Date, zone: string | null): number => {
  const wholeMinute = new Date(
    Math.floor(instant.getTime() / MS_PER_MINUTE) * MS_PER_MINUTE
  );
  return (
    (asUtcMs(wallClockIn(wholeMinute, zone)) - wholeMinute.getTime()) /
    MS_PER_MINUTE
  );
};

const instantOfWallClock = (wall: WallClock, zone: string | null): Date => {
  const naive = asUtcMs(wall);
  const firstGuess =
    naive - offsetMinutesAt(new Date(naive), zone) * MS_PER_MINUTE;
  return new Date(
    naive - offsetMinutesAt(new Date(firstGuess), zone) * MS_PER_MINUTE
  );
};

const twoDigits = (value: number) => String(value).padStart(2, '0');

const clockText = (wall: WallClock) =>
  `${twoDigits(wall.hour)}:${twoDigits(wall.minute)}`;

const offsetText = (minutes: number): string => {
  const sign = minutes >= 0 ? '+' : '-';
  const absolute = Math.abs(minutes);
  return `UTC${sign}${twoDigits(Math.floor(absolute / MINUTES_PER_HOUR))}:${twoDigits(absolute % MINUTES_PER_HOUR)}`;
};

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

const dateText = (wall: WallClock): string => {
  const weekday = new Date(
    Date.UTC(wall.year, wall.month - 1, wall.day)
  ).getUTCDay();
  return `${WEEKDAYS[weekday]}, ${wall.day} ${MONTHS[wall.month - 1]} ${wall.year}`;
};

const dayNumber = (wall: WallClock): number =>
  Math.round(Date.UTC(wall.year, wall.month - 1, wall.day) / MS_PER_DAY);

const dayShiftText = (from: WallClock, to: WallClock): string => {
  const shift = dayNumber(to) - dayNumber(from);
  if (shift === 0) return 'the same day';
  if (shift === 1) return 'the next day';
  if (shift === -1) return 'the previous day';
  return shift > 0 ? `${shift} days later` : `${-shift} days earlier`;
};

const durationText = (minutes: number): string => {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
};

const differenceText = (
  toName: string,
  fromName: string,
  minutes: number
): string => {
  if (minutes === 0) return `${toName} and ${fromName} have the same time.`;
  const direction = minutes > 0 ? 'ahead of' : 'behind';
  return `${toName} is ${durationText(Math.abs(minutes))} ${direction} ${fromName}.`;
};

const CLOCK_TIME =
  /(?<!\d)(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?!\d)/i;
const BARE_CLOCK_TIME =
  /^(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?(?:\s*(?:uhr|h))?$/i;
const NOON = 12;

const clockFromMatch = (
  match: RegExpExecArray
): { hour: number; minute: number } | null => {
  const meridiem = match[3]?.toLowerCase().replace(/\./g, '');
  const rawHour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (meridiem && (rawHour < 1 || rawHour > NOON)) return null;
  const hour = meridiem
    ? (rawHour % NOON) + (meridiem === 'pm' ? NOON : 0)
    : rawHour;
  return hour < 24 && minute < MINUTES_PER_HOUR ? { hour, minute } : null;
};

export const parseClockTime = (
  text: string
): { hour: number; minute: number } | null => {
  const match = BARE_CLOCK_TIME.exec(text.trim());
  return match ? clockFromMatch(match) : null;
};

const AFTERNOON_OR_EVENING =
  'pm|p\\.m\\.|in the (?:afternoon|evening)|tonight|at night|po po[łl]udniu|wieczorem|wieczór|w nocy|nachmittags|abends|nachts|दोपहर|शाम|रात|دوپہر|شام|رات';

const saidForAfternoon = (
  clock: { hour: number; minute: number },
  question: string
): boolean => {
  if (clock.hour === 0 || clock.hour >= NOON) return false;
  const written = `0?${clock.hour}(?:\\s*[:.]\\s*${twoDigits(clock.minute)})?`;
  return new RegExp(
    `(?:${AFTERNOON_OR_EVENING})\\s*(?:को |के |at |um |o )?${written}(?!\\d)|(?<!\\d)${written}\\s*(?:बजे |uhr |o'clock )?(?:${AFTERNOON_OR_EVENING})`,
    'iu'
  ).test(question);
};

const NOW_OR_A_DATE =
  /(?<!\d)(?:19|20)\d{2}(?!\d)|\b(?:now|current|today|teraz|dzi[sś]|jetzt|heute)\b|अभी|आज|ابھی|آج/iu;

const ANY_DIGIT = /[\d\u0966-\u096f\u06f0-\u06f9\u0660-\u0669]/u;

const asksForNowWithoutAClock = (question: string): boolean =>
  NOW_OR_A_DATE.test(question) && !ANY_DIGIT.test(question);

const clockGivenIn = (
  time: string,
  question: string
): { hour: number; minute: number } | 'now' | null => {
  if (asksForNowWithoutAClock(question)) return 'now';
  const exact = parseClockTime(time);
  if (!exact && NOW_OR_A_DATE.test(time)) return 'now';
  const inside = exact ? null : CLOCK_TIME.exec(time);
  const clock = exact ?? (inside ? clockFromMatch(inside) : null);
  if (!clock) return null;
  return saidForAfternoon(clock, `${time} ${question}`)
    ? { ...clock, hour: clock.hour + NOON }
    : clock;
};

const HOURS_PART =
  /(\d+(?:[.,]\d+)?)\s*(?:(?:h|hrs?|hours?|std|stunden?)(?!\p{L})|godz\p{L}*|घंटे|घंटा|گھنٹے|گھنٹہ)/iu;
const MINUTES_PART = /(\d+)\s*(?:m\b|min\p{L}*|मिनट|منٹ)/iu;
const HOURS_COLON_MINUTES = /^(\d{1,2}):(\d{2})$/;
const BARE_HOURS = /^\d+(?:[.,]\d+)?$/;

export const parseDurationMinutes = (text: string): number | null => {
  const trimmed = text.trim();
  const colon = HOURS_COLON_MINUTES.exec(trimmed);
  if (colon) return Number(colon[1]) * MINUTES_PER_HOUR + Number(colon[2]);
  if (BARE_HOURS.test(trimmed)) {
    return Math.round(Number(trimmed.replace(',', '.')) * MINUTES_PER_HOUR);
  }
  const hours = HOURS_PART.exec(trimmed);
  const withoutHours = hours ? trimmed.replace(hours[0], ' ') : trimmed;
  const minutes = MINUTES_PART.exec(withoutHours);
  if (!hours && !minutes) return null;
  return Math.round(
    Number((hours?.[1] ?? '0').replace(',', '.')) * MINUTES_PER_HOUR +
      Number(minutes?.[1] ?? 0)
  );
};

export interface TimeConversionRequest {
  to: string;
  from?: string | null;
  time?: string | null;
  duration?: string | null;
}

const HERE = 'your local time';

const unknownPlace = (place: string) =>
  `Error: unknown place "${place}". Write the city exactly as the user wrote it, or a major city in English such as Tokyo.`;

const ANOTHER_PLACES_TIME =
  /time zone|timezone|time difference|strefa czasow|strefie czasow|r[óo][żz]nica czasu|zeitzone|zeitverschiebung|ortszeit|समय क्षेत्र|टाइम ज़ोन|ٹائم زون/iu;
const ASKS_THE_HOUR =
  /what (?:local )?time|what(?:'s| is) the time|current time|kt[óo]r(?:a|ej) (?:b[eę]dzie |jest |teraz |jest teraz |tam )*godzin|o kt[óo]rej|wie sp[äa]t|wie viel uhr|wieviel uhr|um wie viel uhr|कितने बजे|क्या समय|समय क्या|کتنے بجے|کیا وقت|وقت کیا/iu;
const LANDS_OR_ARRIVES =
  /\bland(?:s|ing)?\b|\barriv\p{L}*|l[aą]duj\p{L}*|wyl[aą]duj\p{L}*|dolec\p{L}*|\blande\p{L}*|\bankomm\p{L}*|ankunft|पहुँच|पहुंच|उतर|پہنچ|اتر/iu;
const ARRIVAL_NEEDS_DURATION =
  'Error: a landing or arrival time needs the length of the trip. Call convert_time again with from = the city you leave, to = the city you arrive in, time = the departure time and duration = the flight length, for example 8h. If you do not know the length, search for it first.';

export const convertTime = (
  request: TimeConversionRequest,
  now: Date,
  question = ''
): string => {
  const mentioned = placesNamedIn(question);
  const fromQuestion = (otherZone: string | null): NamedPlace | null => {
    const others = mentioned.filter((place) => place.zone !== otherZone);
    return others.length === 1 ? others[0] : null;
  };
  const askedToZone = zoneOfPlace(request.to);
  const askedFromZone = request.from ? zoneOfPlace(request.from) : null;
  const unusedNamedPlaces = mentioned.filter(
    (place) => place.zone !== askedToZone && place.zone !== askedFromZone
  );
  const isNotNamedInQuestion = (zone: string | null) =>
    mentioned.length >= 2 &&
    zone !== null &&
    !mentioned.some((place) => place.zone === zone);
  const onlyUnusedPlace =
    unusedNamedPlaces.length === 1 ? unusedNamedPlaces[0] : null;
  const fromMisread = isNotNamedInQuestion(askedFromZone)
    ? onlyUnusedPlace
    : null;
  const followUpPlace =
    mentioned.length === 1 &&
    askedToZone !== null &&
    askedFromZone !== null &&
    onlyUnusedPlace
      ? onlyUnusedPlace
      : null;
  const toMisread =
    followUpPlace ??
    (!fromMisread && isNotNamedInQuestion(askedToZone)
      ? onlyUnusedPlace
      : null);
  const toFallback =
    toMisread ?? (askedToZone ? null : fromQuestion(askedFromZone));
  const toZone = toFallback?.zone ?? askedToZone ?? null;
  if (!toZone) return unknownPlace(request.to);
  const fromFallback =
    request.from && !askedFromZone ? fromQuestion(toZone) : null;
  const fromIsNotAPlace =
    request.from !== undefined &&
    request.from !== null &&
    !askedFromZone &&
    !fromFallback &&
    NOW_OR_A_DATE.test(request.from);
  const fromZone =
    fromMisread?.zone ?? askedFromZone ?? fromFallback?.zone ?? null;
  if (request.from && !fromZone && !fromIsNotAPlace) {
    return unknownPlace(request.from);
  }
  const toName = toFallback?.name ?? request.to;
  const fromName = fromIsNotAPlace
    ? HERE
    : (fromMisread?.name ?? fromFallback?.name ?? request.from ?? HERE);
  if (LANDS_OR_ARRIVES.test(question) && request.time && !request.duration) {
    return ARRIVAL_NEEDS_DURATION;
  }

  const given = request.time ? clockGivenIn(request.time, question) : 'now';
  if (given === null) {
    return `Error: could not read the time "${request.time}". Write it as 15:00.`;
  }
  const clock = given === 'now' ? null : given;
  const added = request.duration
    ? parseDurationMinutes(request.duration)
    : null;
  if (request.duration && added === null) {
    return `Error: could not read the duration "${request.duration}". Write it as 7h 30m.`;
  }

  const start = clock
    ? instantOfWallClock({ ...wallClockIn(now, fromZone), ...clock }, fromZone)
    : now;
  const end = new Date(start.getTime() + (added ?? 0) * MS_PER_MINUTE);
  const startWall = wallClockIn(start, fromZone);
  const endWall = wallClockIn(end, toZone);
  const fromOffset = offsetMinutesAt(start, fromZone);
  const toOffset = offsetMinutesAt(end, toZone);
  const difference = differenceText(
    toName,
    fromName,
    toOffset - offsetMinutesAt(end, fromZone)
  );

  if (added !== null) {
    return (
      `Answer with this landing time: the arrival is ${clockText(endWall)} ${toName} time (${offsetText(toOffset)}), ` +
      `${dayShiftText(startWall, endWall)}, ${dateText(endWall)}. ` +
      `It already counts the ${durationText(added)} trip leaving ${fromName} at ${clockText(startWall)} (${offsetText(fromOffset)}) and the time zone change. ${difference}`
    );
  }
  if (!clock) {
    return (
      `It is now ${clockText(endWall)} in ${toName} (${offsetText(toOffset)}), ${dateText(endWall)}. ` +
      (request.from || toOffset !== fromOffset
        ? `In ${fromName} it is ${clockText(startWall)}. ${difference}`
        : '')
    ).trim();
  }
  return (
    `${clockText(startWall)} in ${fromName} (${offsetText(fromOffset)}) is ${clockText(endWall)} in ${toName} ` +
    `(${offsetText(toOffset)}), ${dayShiftText(startWall, endWall)}, ${dateText(endWall)}. ${difference}`
  );
};

const ASKS_THE_HOUR_NOW =
  /what time is it|what(?:'s| is) the time|current time|kt[óo]ra (?:jest |teraz |jest teraz |tam )*godzin|wie sp[äa]t ist|wie viel uhr ist|wieviel uhr ist|अभी कितने बजे|क्या समय|समय क्या|ابھی کتنے بجے|کیا وقت|وقت کیا/iu;
const STATES_A_CLOCK_TIME =
  /(?<!\d)\d{1,2}[:.]\d{2}(?!\d)|\b\d{1,2}\s*(?:am|pm)\b/iu;

const namesAPlace = (question: string): boolean =>
  zoneOfPlace(question.replace(/\d/g, ' ')) !== null;

export const asksForTimeElsewhere = (question: string): boolean =>
  ANOTHER_PLACES_TIME.test(question) ||
  (ASKS_THE_HOUR.test(question) &&
    (LANDS_OR_ARRIVES.test(question) || namesAPlace(question)));

export const needsTimeConversion = (question: string): boolean => {
  if (ANOTHER_PLACES_TIME.test(question)) return true;
  if (!ASKS_THE_HOUR.test(question)) return false;
  if (STATES_A_CLOCK_TIME.test(question)) {
    return LANDS_OR_ARRIVES.test(question) || namesAPlace(question);
  }
  return ASKS_THE_HOUR_NOW.test(question) && namesAPlace(question);
};

const MAX_FOLLOW_UP_WORDS = 6;

export const continuesTimeQuestion = (
  question: string,
  earlierUserMessages: string[] = []
): boolean => {
  const previous = [...earlierUserMessages]
    .reverse()
    .find((message) => message.trim() !== question.trim());
  return (
    previous !== undefined &&
    needsTimeConversion(previous) &&
    question.trim().split(/\s+/).length <= MAX_FOLLOW_UP_WORDS &&
    namesAPlace(question)
  );
};
