import {
  asksForTimeElsewhere,
  continuesTimeQuestion,
  convertTime,
  needsTimeConversion,
  parseClockTime,
  parseDurationMinutes,
  zoneOfPlace,
} from '../utils/tools/timeZones';

const WINTER = new Date('2026-12-16T12:00:00Z');
const SUMMER = new Date('2026-07-01T12:00:00Z');

describe('zoneOfPlace', () => {
  it.each([
    ['Tokyo', 'Asia/Tokyo'],
    ['Tokio', 'Asia/Tokyo'],
    ['w Nowym Jorku', 'America/New_York'],
    ['New York City', 'America/New_York'],
    ['Warszawie', 'Europe/Warsaw'],
    ['München', 'Europe/Berlin'],
    ['नई दिल्ली', 'Asia/Kolkata'],
    ['کراچی', 'Asia/Karachi'],
    ['और दुबई में?', 'Asia/Dubai'],
    ['Asia/Kolkata', 'Asia/Kolkata'],
    ['IST', 'Asia/Kolkata'],
  ])('reads %s as %s', (place, zone) => {
    expect(zoneOfPlace(place)).toBe(zone);
  });

  it('does not find a zone abbreviation inside an ordinary word', () => {
    expect(zoneOfPlace('the best list')).toBeNull();
  });

  it('returns null for a place it does not know', () => {
    expect(zoneOfPlace('Atlantis')).toBeNull();
  });
});

describe('parseClockTime', () => {
  it.each([
    ['15:00', 15, 0],
    ['9.30', 9, 30],
    ['3 pm', 15, 0],
    ['12 am', 0, 0],
    ['11:00 Uhr', 11, 0],
  ])('reads %s', (text, hour, minute) => {
    expect(parseClockTime(text)).toEqual({ hour, minute });
  });

  it('rejects an hour that does not exist', () => {
    expect(parseClockTime('25:00')).toBeNull();
  });
});

describe('parseDurationMinutes', () => {
  it.each([
    ['7h 30m', 450],
    ['8 hours', 480],
    ['7.5', 450],
    ['7:45', 465],
    ['45 min', 45],
    ['8 godzin 10 minut', 490],
    ['11h40m', 700],
    ['11 Stunden 40 Minuten', 700],
  ])('reads %s as %d minutes', (text, minutes) => {
    expect(parseDurationMinutes(text)).toBe(minutes);
  });
});

describe('convertTime', () => {
  it('answers for the city the question names when the call swaps in a different one', () => {
    const result = convertTime(
      { to: 'London', from: 'Kolkata', time: '9:00 PM' },
      WINTER,
      'اگر کراچی میں رات 9:00 بجے ہیں تو لندن میں کتنے بجے ہوں گے؟'
    );
    expect(result).toContain('is 16:00 in London');
  });

  it('keeps the earlier city of a follow-up that names only the new one', () => {
    const result = convertTime(
      { to: 'Nowy Jorku', from: 'Warszawa', time: '15:00' },
      WINTER,
      'A w Nowym Jorku?'
    );
    expect(result).toContain('15:00 in Warszawa (UTC+01:00) is 09:00');
  });

  it('answers a follow-up for its new city when the call repeats the earlier one', () => {
    const result = convertTime(
      { to: 'Tokio', from: 'Warszawa', time: '15:00' },
      WINTER,
      'A w Nowym Jorku?'
    );
    expect(result).toContain('15:00 in Warszawa (UTC+01:00) is 09:00');
  });

  it('gives the time now when the question asks for now and the call invents a clock', () => {
    const result = convertTime(
      { to: 'Sydney', from: 'London', time: '13:45' },
      WINTER,
      'What time is it in Sydney right now?'
    );
    expect(result).toContain('It is now 23:00 in Sydney');
  });

  it('keeps an extra city the question does not contradict', () => {
    const result = convertTime(
      { to: 'Sydney', from: 'London' },
      WINTER,
      'What time is it in Sydney right now?'
    );
    expect(result).toContain('In London it is 12:00.');
  });

  it('moves a Warsaw afternoon eight hours ahead to Tokyo in winter', () => {
    const result = convertTime(
      { to: 'Tokyo', from: 'Warsaw', time: '15:00' },
      WINTER
    );
    expect(result).toContain('15:00 in Warsaw (UTC+01:00) is 23:00 in Tokyo');
    expect(result).toContain('the same day');
    expect(result).toContain('Tokyo is 8 h ahead of Warsaw.');
  });

  it('moves the same Warsaw afternoon only seven hours ahead in summer', () => {
    expect(
      convertTime({ to: 'Tokyo', from: 'Warsaw', time: '15:00' }, SUMMER)
    ).toContain('15:00 in Warsaw (UTC+02:00) is 22:00 in Tokyo');
  });

  it('moves a Warsaw afternoon back to the New York morning', () => {
    const result = convertTime(
      { to: 'New York', from: 'Warsaw', time: '15:00' },
      WINTER
    );
    expect(result).toContain('is 09:00 in New York (UTC-05:00)');
    expect(result).toContain('New York is 6 h behind Warsaw.');
  });

  it('says the next day when the time crosses midnight', () => {
    expect(
      convertTime({ to: 'Sydney', from: 'London', time: '20:00' }, WINTER)
    ).toContain('is 07:00 in Sydney (UTC+11:00), the next day');
  });

  it('gives a half-hour zone its half hour', () => {
    expect(
      convertTime({ to: 'Delhi', from: 'Karachi', time: '10:00' }, WINTER)
    ).toContain('is 10:30 in Delhi (UTC+05:30)');
  });

  it('lands a westbound flight in local time, earlier than the flight is long', () => {
    const result = convertTime(
      { to: 'New York', from: 'London', time: '11:00', duration: '8h' },
      WINTER
    );
    expect(result).toContain('the arrival is 14:00 New York time (UTC-05:00)');
    expect(result).not.toContain('19:00');
    expect(
      result.startsWith('Answer with this landing time: the arrival is 14:00')
    ).toBe(true);
  });

  it('gives the time there now when no time is passed', () => {
    expect(convertTime({ to: 'Tokyo', from: 'Warsaw' }, WINTER)).toContain(
      'It is now 21:00 in Tokyo (UTC+09:00), Wednesday, 16 December 2026. In Warsaw it is 13:00.'
    );
  });

  it('reads an evening hour from the question when the call dropped it', () => {
    expect(
      convertTime(
        { to: 'न्यूयॉर्क', from: 'दिल्ली', time: '6:00' },
        WINTER,
        'अगर दिल्ली में शाम 6:00 बजे हैं तो न्यूयॉर्क में कितने बजे होंगे?'
      )
    ).toContain('18:00 in दिल्ली (UTC+05:30) is 07:30 in न्यूयॉर्क');
  });

  it('leaves a morning hour alone when the question says nothing about evening', () => {
    expect(
      convertTime(
        { to: 'New York', from: 'Delhi', time: '6:00' },
        WINTER,
        'If it is 6:00 in Delhi, what time is it in New York?'
      )
    ).toContain('06:00 in Delhi');
  });

  it('answers for now when the call passes a date instead of a clock time', () => {
    expect(
      convertTime({ to: 'Sydney', time: 'Wednesday, 16 December 2026' }, WINTER)
    ).toContain('It is now 23:00 in Sydney');
  });

  it('reads a clock time written with words around it', () => {
    expect(
      convertTime({ to: 'Tokyo', from: 'Warsaw', time: '15:00 CET' }, WINTER)
    ).toContain('15:00 in Warsaw');
  });

  it('refuses a landing time without the length of the trip', () => {
    const question =
      'If I leave London at 11:00, what local time do I land in New York?';
    expect(
      convertTime(
        { to: 'London', from: 'New York', time: '11:00' },
        WINTER,
        question
      )
    ).toMatch(/^Error: a landing or arrival time needs the length of the trip/);
    expect(
      convertTime(
        { to: 'New York', from: 'London', time: '11:00', duration: '8h' },
        WINTER,
        question
      )
    ).toContain('the arrival is 14:00 New York time');
  });

  it('takes the city from the question when the call misspells it', () => {
    expect(
      convertTime(
        { to: 'London', from: 'Krakatai', time: '21:00' },
        WINTER,
        'اگر کراچی میں رات 9:00 بجے ہیں تو لندن میں کتنے بجے ہوں گے؟'
      )
    ).toContain('(UTC+05:00) is 16:00 in London');
  });

  it('does not guess between two other cities in the question', () => {
    expect(
      convertTime(
        { to: 'London', from: 'Krakatai', time: '21:00' },
        WINTER,
        'Karachi 21:00 and Tokyo, what time in London?'
      )
    ).toMatch(/^Error: unknown place "Krakatai"/);
  });

  it('reads a city spelt a letter or two off', () => {
    expect(zoneOfPlace('Kraachi')).toBe('Asia/Karachi');
    expect(zoneOfPlace('Londra')).toBe('Europe/London');
    expect(zoneOfPlace('Sidney')).toBe('Australia/Sydney');
  });

  it('does not stretch a short or distant name to a city', () => {
    expect(zoneOfPlace('Rome2')).toBe('Europe/Rome');
    expect(zoneOfPlace('Bonn')).toBeNull();
    expect(zoneOfPlace('Krakatai')).toBeNull();
  });

  it('answers for now when the call passes a date as the origin city', () => {
    expect(
      convertTime({ to: 'Sydney', from: 'Wednesday, 16 December 2026' }, WINTER)
    ).toContain('It is now 23:00 in Sydney');
  });

  it('asks for another name instead of guessing an unknown place', () => {
    expect(
      convertTime({ to: 'Atlantis', from: 'Warsaw', time: '15:00' }, WINTER)
    ).toMatch(/^Error: unknown place "Atlantis"/);
  });

  it('asks for the time again instead of converting an unreadable one', () => {
    expect(
      convertTime({ to: 'Tokyo', from: 'Warsaw', time: 'afternoon' }, WINTER)
    ).toMatch(/^Error: could not read the time/);
  });
});

describe('needsTimeConversion', () => {
  it.each([
    'Która jest teraz godzina w Tokio, jeśli w Warszawie jest 15:00?',
    'If I leave London at 11:00, what local time do I land in New York?',
    'What time is it in Tokyo right now?',
    'What is the time difference between Delhi and London?',
    'Wie spät ist es in New York, wenn es in Berlin 18:00 ist?',
    'अभी कितने बजे हैं न्यूयॉर्क में?',
  ])('requires the tool for: %s', (question) => {
    expect(needsTimeConversion(question)).toBe(true);
  });

  it.each([
    'What time does the India match start today?',
    'How long is a direct flight from London to New York?',
    'What is the price of an iPhone 17 in India?',
    'O której zamykają Biedronkę?',
  ])('does not require the tool for: %s', (question) => {
    expect(needsTimeConversion(question)).toBe(false);
  });
});

describe('asksForTimeElsewhere', () => {
  it('offers the tool for a match time in a named country', () => {
    expect(
      asksForTimeElsewhere('What time does the India match start today?')
    ).toBe(true);
  });

  it('does not offer the tool for a question with no clock in it', () => {
    expect(asksForTimeElsewhere('Who is the prime minister of India?')).toBe(
      false
    );
  });
});

describe('continuesTimeQuestion', () => {
  const TIME_QUESTION =
    'Która jest teraz godzina w Tokio, jeśli w Warszawie jest 15:00?';

  it('reads a short follow-up naming another city as the same question', () => {
    expect(continuesTimeQuestion('A w Nowym Jorku?', [TIME_QUESTION])).toBe(
      true
    );
  });

  it('looks past the follow-up itself when the history already holds it', () => {
    expect(
      continuesTimeQuestion('A w Nowym Jorku?', [
        TIME_QUESTION,
        'A w Nowym Jorku?',
      ])
    ).toBe(true);
  });

  it('leaves a follow-up alone when the turn before was not about time', () => {
    expect(
      continuesTimeQuestion('A w Nowym Jorku?', ['Jaka jest pogoda w Tokio?'])
    ).toBe(false);
  });

  it('leaves a new long question alone even after a time question', () => {
    expect(
      continuesTimeQuestion(
        'Who is the mayor of New York and when was he elected to office?',
        [TIME_QUESTION]
      )
    ).toBe(false);
  });
});
