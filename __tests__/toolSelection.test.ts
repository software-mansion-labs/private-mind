import prompts from './fixtures/toolPrompts.json';
import { createChatTools, type ChatTool } from '../utils/tools/chatTools';
import {
  asksAboutRatherThanRequests,
  inCatalogOrder,
  cuedToolNames,
  selectToolsForTurn,
} from '../utils/tools/toolSelection';
import { MAX_TOOLS_PER_TURN } from '../constants/tool-calling';

const allTools = (): ChatTool[] =>
  createChatTools({
    now: () => new Date(2026, 10, 26),
    readDeviceStatus: async () => ({
      batteryLevel: 1,
      charging: true,
      freeStorageBytes: 1,
      totalStorageBytes: 1,
    }),
    searchWeb: async () => '',
    searchDocuments: async () => '',
    searchConversations: async () => '',
    convertCurrency: async () => '',
    actions: {
      copyText: async () => {},
      openUrl: async () => true,
      openMap: async () => 'launched' as const,
      clock: {
        setTimer: async () => true,
        setAlarm: async () => true,
        dismissAlarm: async () => true,
      },
    },
    calendar: {
      readEvents: async () => [],
      addEvent: async () => 'unknown' as const,
      updateEvent: async () => 'saved' as const,
    },
    contacts: {
      findContacts: async () => [],
      findContactByAddress: async () => null,
      composeMessage: async () => true,
      composeEmail: async () => true,
      addContact: async () => 'saved' as const,
      dial: async () => true,
    },
    messages: {
      readMessages: async () => [],
    },
    phone: {
      music: {
        apps: async () => [],
        play: async () => ({ result: 'launched' as const }),
      },
      setFlashlight: async () => true,
      apps: { list: () => [], open: async () => true },
    },
  }).tools;

type Prompt = (typeof prompts)[number] & { web?: boolean; docs?: boolean };

type Turn = { text: string; web?: boolean; docs?: boolean };

const offeredFor = (prompt: Turn) =>
  selectToolsForTurn(
    prompt.text,
    { hasDocuments: prompt.docs === true, webEnabled: prompt.web === true },
    allTools()
  ).map((tool) => tool.schema.name);

const missesOf = (prompt: Prompt) =>
  prompt.expect.filter((name) => !offeredFor(prompt).includes(name));

const ACTIONS = [
  'set_timer',
  'set_reminder',
  'copy_to_clipboard',
  'open_link',
  'open_map',
  'add_calendar_event',
  'edit_calendar_event',
  'send_message',
  'send_email',
  'call_phone',
];

describe('selectToolsForTurn', () => {
  it('knows all twenty-five tools when every dependency is there', () => {
    expect(allTools()).toHaveLength(25);
  });

  it(`never offers more than ${MAX_TOOLS_PER_TURN} tools`, () => {
    for (const prompt of prompts as Prompt[]) {
      expect(offeredFor(prompt).length).toBeLessThanOrEqual(MAX_TOOLS_PER_TURN);
    }
  });

  it('offers no tool when the question cues none, so the turn needs no schemas', () => {
    expect(offeredFor({ text: 'Write a haiku about autumn.' })).toEqual([]);
    expect(offeredFor({ text: 'Say OK.' })).toEqual([]);
  });

  it('offers an action only when the question names it', () => {
    expect(offeredFor({ text: 'Tell me about Paris.' })).not.toEqual(
      expect.arrayContaining(['open_map'])
    );
    expect(offeredFor({ text: 'Show Paris on the map.' })).toContain(
      'open_map'
    );
  });

  it('offers document search whenever the chat has documents', () => {
    expect(offeredFor({ text: 'What is the deposit?', docs: true })).toContain(
      'search_documents'
    );
  });

  it('offers web search whenever Web is on, and never when it is off', () => {
    expect(offeredFor({ text: 'Hello', web: true })).toContain('web_search');
    expect(offeredFor({ text: 'Search the latest news' })).not.toContain(
      'web_search'
    );
  });

  it('puts a cued action ahead of the defaults when the list is full', () => {
    const offered = offeredFor({
      text: 'Remind me at 18:30 to check the battery, today, and copy 5 km in miles',
      docs: true,
      web: true,
    });
    expect(offered.slice(0, 2)).toEqual(['set_reminder', 'copy_to_clipboard']);
    expect(offered).toHaveLength(MAX_TOOLS_PER_TURN);
  });

  it('reads cues in Polish and Hindi', () => {
    expect(cuedToolNames('Ustaw minutnik na 15 minut')).toContain('set_timer');
    expect(cuedToolNames('ताज महल नक्शे पर दिखाओ')).toContain('open_map');
  });

  it('offers reading messages for a question about what someone wrote', () => {
    expect(offeredFor({ text: 'Co napisała mi Ania?' })).toContain(
      'read_messages'
    );
    expect(offeredFor({ text: 'Did I get any new texts?' })).toContain(
      'read_messages'
    );
    expect(
      offeredFor({ text: 'What did Tomek write in the family group?' })
    ).toContain('read_messages');
    expect(offeredFor({ text: 'Has the landlord sent anything?' })).toContain(
      'read_messages'
    );
    expect(offeredFor({ text: 'क्या मेरे पास कोई नया संदेश है?' })).toContain(
      'read_messages'
    );
  });

  it('does not offer reading messages for a question about who wrote a book', () => {
    expect(cuedToolNames('Who wrote Pan Tadeusz?')).not.toContain(
      'read_messages'
    );
    expect(cuedToolNames('Kto napisał Lalkę?')).not.toContain('read_messages');
  });

  it('offers both reading and sending when the user asks to answer a message', () => {
    const offered = offeredFor({ text: 'Odpisz na wiadomość od Ani, że będę' });
    expect(offered).toContain('read_messages');
    expect(offered).toContain('send_message');
  });

  it('offers music, the flashlight and apps for the requests people make most', () => {
    expect(offeredFor({ text: 'Play some jazz' })).toContain('play_music');
    expect(offeredFor({ text: 'Puść coś Dawida Podsiadło' })).toContain(
      'play_music'
    );
    expect(offeredFor({ text: 'कोई गाना बजाओ' })).toContain('play_music');
    expect(offeredFor({ text: 'Włącz latarkę' })).toContain('set_flashlight');
    expect(offeredFor({ text: 'Turn off the flashlight' })).toContain(
      'set_flashlight'
    );
    expect(offeredFor({ text: 'Otwórz Spotify' })).toContain('open_app');
  });

  it('offers a calendar event for a reminder on a later day', () => {
    expect(
      offeredFor({ text: 'Przypomnij mi w piątek o 9, żeby zapłacić czynsz' })
    ).toEqual(expect.arrayContaining(['set_reminder', 'add_calendar_event']));
    expect(
      offeredFor({ text: 'Remind me on Monday at 8 to call the bank' })
    ).toEqual(expect.arrayContaining(['set_reminder', 'add_calendar_event']));
    expect(
      offeredFor({ text: 'Remind me at 18:30 to call mom' })
    ).not.toContain('add_calendar_event');
  });

  it('cues the calculator on bare arithmetic', () => {
    expect(cuedToolNames('17*23?')).toContain('calculate');
    expect(cuedToolNames('What is 100-37?')).toContain('calculate');
  });

  it('does not read a date, a clock time or "summarize" as arithmetic', () => {
    expect(
      cuedToolNames('Add a dentist appointment on 2026-12-10 at 15:00.')
    ).not.toContain('calculate');
    expect(cuedToolNames('Summarize the attached report.')).not.toContain(
      'calculate'
    );
    expect(cuedToolNames('What is the sum of 4, 8 and 15?')).toContain(
      'calculate'
    );
  });

  it('reads "napisz <komuś>, że" as a text message, not a poem', () => {
    expect(
      cuedToolNames('Napisz Ani, że po dentyście do niej zadzwonię.')
    ).toContain('send_message');
    expect(cuedToolNames('Napisz mamie że będę później')).toContain(
      'send_message'
    );
    expect(cuedToolNames('Napisz wiersz o kocie.')).not.toContain(
      'send_message'
    );
  });

  it('does not read a greeting as a question about the day', () => {
    expect(
      cuedToolNames('Przetłumacz na angielski: dzień dobry, jak się masz?')
    ).not.toContain('get_current_datetime');
    expect(cuedToolNames('Guten Tag! Übersetze das bitte.')).not.toContain(
      'get_current_datetime'
    );
    expect(cuedToolNames('Jaki dzień jest dzisiaj?')).toContain(
      'get_current_datetime'
    );
  });

  it('offers the expected tool for every prompt in the evaluation set', () => {
    const misses = (prompts as Prompt[])
      .filter((prompt) => missesOf(prompt).length > 0)
      .map((prompt) => `${prompt.id}: ${missesOf(prompt).join(',')}`);
    expect(misses).toEqual([]);
  });

  it('keeps actions away from questions that only talk about them', () => {
    const offeredAnAction = (prompts as Prompt[])
      .filter((prompt) => prompt.cat === 'no-action' || prompt.cat === 'none')
      .filter((prompt) =>
        offeredFor(prompt).some((name) => ACTIONS.includes(name))
      )
      .map((prompt) => prompt.id);
    expect(offeredAnAction).toEqual([]);
  });

  it('still offers an action for a request phrased as a polite question', () => {
    expect(
      offeredFor({ text: 'Can you set a timer for 5 minutes?' })
    ).toContain('set_timer');
    expect(
      offeredFor({ text: 'Could you text Ania that I am late?' })
    ).toContain('send_message');
    expect(offeredFor({ text: 'Czy możesz zadzwonić do mamy?' })).toContain(
      'call_phone'
    );
  });

  it('treats asking the way somewhere as a request for the map', () => {
    expect(
      offeredFor({ text: 'How do I get to the nearest train station?' })
    ).toContain('open_map');
    expect(offeredFor({ text: 'Jak dojechać na dworzec?' })).toContain(
      'open_map'
    );
  });

  it('keeps the information tools a question needs', () => {
    expect(
      offeredFor({ text: 'What time is my dentist appointment?' })
    ).toContain('read_calendar');
    expect(offeredFor({ text: "What is Tomasz's phone number?" })).toContain(
      'find_contact'
    );
  });

  it('does not read "timer" as a question about the time', () => {
    expect(cuedToolNames('How do I use a kitchen timer?')).not.toContain(
      'get_current_datetime'
    );
    expect(cuedToolNames('What time is it?')).toContain('get_current_datetime');
    expect(cuedToolNames("What's the time?")).toContain('get_current_datetime');
  });

  it('does not read "called" as a request to call', () => {
    expect(cuedToolNames('What was it called?')).not.toContain('call_phone');
    expect(cuedToolNames('Call Ania.')).toContain('call_phone');
    expect(cuedToolNames('Can you call mom')).toContain('call_phone');
    expect(cuedToolNames('Give Tomasz a call')).toContain('call_phone');
  });

  it('reads a Hindi question word anywhere in the sentence', () => {
    expect(asksAboutRatherThanRequests('टाइमर का आविष्कार किसने किया?')).toBe(
      true
    );
    expect(asksAboutRatherThanRequests('किसी को मैसेज भेजो')).toBe(false);
  });
});

describe('selection on prompts it was not tuned on', () => {
  const heldOut = require('./fixtures/toolPromptsHeldOut.json') as Prompt[];

  it('misses only the cues it has no word for', () => {
    const misses = heldOut
      .filter((prompt) => missesOf(prompt).length > 0)
      .map((prompt) => prompt.id);
    expect(misses).toEqual([]);
  });
});

describe('requests that name no tool word', () => {
  const offeredAfter = (text: string, previousTools: string[]) =>
    selectToolsForTurn(
      text,
      { hasDocuments: false, webEnabled: false, previousTools },
      allTools()
    ).map((tool) => tool.schema.name);

  it.each(['Who is Tomasz?', 'Kto to jest Tomasz Nowak?', 'Kim jest Ania?'])(
    'looks up the person %j names in the contacts',
    (text) => {
      expect(offeredFor({ text })).toContain('find_contact');
    }
  );

  it('does not look up a person who is not named', () => {
    expect(
      offeredFor({ text: 'Who is the president of Poland?' })
    ).not.toContain('find_contact');
  });

  it.each([
    'Put a reminder in my calendar for next Monday at 9 am to pay the rent.',
    'Pop the dentist on my calendar for Friday.',
    'Wpisz mi w kalendarzu siłownię w środę.',
  ])('adds an event when %j asks to put something in the calendar', (text) => {
    expect(offeredFor({ text })).toContain('add_calendar_event');
  });

  it.each([
    'Add lunch with Ania on the 20th at 1 pm.',
    'Schedule a call with Tomasz tomorrow at 10.',
    'Book dinner next Friday at 7pm.',
    'Dodaj obiad z Anią jutro o 13.',
    'Zaplanuj spotkanie z Tomkiem 20 grudnia.',
  ])(
    'adds an event when %j gives a time without naming the calendar',
    (text) => {
      expect(offeredFor({ text })).toContain('add_calendar_event');
    }
  );

  it.each([
    'Przesuń dentystę na piątek.',
    'Przełóż to, co mam jutro po południu, na 18.',
    'Zmień godzinę spotkania z Anią na 15.',
    'Reschedule my dentist appointment to Monday.',
    'Move the standup tomorrow to 10.',
    'Verschieb den Zahnarzt auf Freitag.',
    'Mueve la cita de mañana a las 6.',
    'कल का अपॉइंटमेंट शाम को खिसका दो।',
    'सोमवार शाम वाला डॉक्टर का अपॉइंटमेंट 7 बजे शिफ्ट कर दो',
    "Rename tomorrow's standup to Daily.",
  ])('changes an event when %j asks to move it', (text) => {
    expect(offeredFor({ text })).toContain('edit_calendar_event');
  });

  it.each(['Jak przesunąć zdjęcie w Wordzie?', 'What does postpone mean?'])(
    'does not offer the change for a question about %j',
    (text) => {
      expect(offeredFor({ text })).not.toContain('edit_calendar_event');
    }
  );

  it('keeps adding numbers a sum, not an event', () => {
    expect(offeredFor({ text: 'Dodaj 5 do 7.' })).not.toContain(
      'add_calendar_event'
    );
    expect(offeredFor({ text: 'Add 15 and 27.' })).not.toContain(
      'add_calendar_event'
    );
  });

  it.each([
    'Sorry, I meant 2,450 PLN. Write it again with that.',
    'Actually make it 3 pm instead.',
    'Jednak 15 minut.',
    'Przepraszam, chodziło mi o środę.',
  ])('offers the previous action again when %j corrects it', (text) => {
    expect(offeredAfter(text, ['send_email'])).toContain('send_email');
  });

  it.each([
    ['Dentysta', 'Dodaj wydarzenie na jutro 8'],
    ['o 15', 'Dodaj wizytę u dentysty jutro'],
    ['jutro o 15', 'Dodaj spotkanie z Anią do kalendarza'],
    ['डॉक्टर, शाम 5 बजे', 'कल एक इवेंट जोड़ो'],
    ['Dentist', 'Add an event tomorrow at 8'],
  ])(
    'keeps the tools of the question %j answers, %j, when the model asked for a missing detail',
    (reply, previousQuestion) => {
      expect(
        selectToolsForTurn(
          reply,
          { hasDocuments: false, webEnabled: false, previousQuestion },
          allTools()
        ).map((tool) => tool.schema.name)
      ).toContain('add_calendar_event');
    }
  );

  it.each([
    ['że spóźnię się 10 minut', 'Napisz SMS do Ani', 'send_message'],
    ['Tell her I paid the invoice', 'Email Ania', 'send_email'],
  ])(
    'keeps the tools of the question %j answers after the card for %j was cancelled',
    (reply, previousQuestion, tool) => {
      expect(
        selectToolsForTurn(
          reply,
          {
            hasDocuments: false,
            webEnabled: false,
            previousQuestion,
            previousTools: [tool],
            previousToolsUnfinished: true,
          },
          allTools()
        ).map((offered) => offered.schema.name)
      ).toContain(tool);
    }
  );

  it.each([
    ['Tak', 'Chcesz, abym oddzwonił na numer 601 300 400?', 'call_phone'],
    ['Yes', 'Should I text Tomasz that you are running late?', 'send_message'],
    ['Tak, proszę', 'Mam sprawdzić Twój kalendarz na jutro?', 'read_calendar'],
  ])(
    'offers the tool the model proposed when the user answers %j to %j',
    (reply, previousOffer, tool) => {
      expect(
        selectToolsForTurn(
          reply,
          {
            hasDocuments: false,
            webEnabled: false,
            previousQuestion: 'Sprawdź ostatnią wiadomość od Ani',
            previousTools: ['read_messages'],
            previousToolsSucceeded: true,
            previousAnswerAsked: true,
            previousOffer,
          },
          allTools()
        ).map((offered) => offered.schema.name)
      ).toContain(tool);
    }
  );

  it('ignores the closing question of the last answer when the user moves on', () => {
    expect(
      selectToolsForTurn(
        'Tell me a short joke about landlords and their tenants.',
        {
          hasDocuments: false,
          webEnabled: false,
          previousQuestion: 'Read my last message',
          previousTools: ['read_messages'],
          previousToolsSucceeded: true,
          previousOffer: 'Should I call her back?',
        },
        allTools()
      ).map((offered) => offered.schema.name)
    ).not.toContain('call_phone');
  });

  it.each(['Oddzwoń do Ani', 'Oddzwoń na ten numer'])(
    'offers a call for %j',
    (question) => {
      expect(
        selectToolsForTurn(
          question,
          { hasDocuments: false, webEnabled: false },
          allTools()
        ).map((offered) => offered.schema.name)
      ).toContain('call_phone');
    }
  );

  it.each([
    'Dodaj kontakt Jan Mechanik 601 300 400',
    'Zapisz numer 601 300 400 jako Jan',
    'Add a contact: Jan, 601 300 400',
    'Save the number 601 300 400 to my contacts as Jan',
  ])('offers a new contact for %j', (question) => {
    expect(
      selectToolsForTurn(
        question,
        { hasDocuments: false, webEnabled: false },
        allTools()
      ).map((offered) => offered.schema.name)
    ).toContain('add_contact');
  });

  it.each([
    'Znajdź numer do najbliższego mechanika i zadzwoń',
    'Gdzie jest najbliższa apteka?',
    'Jakiś warsztat w pobliżu?',
    'Find a pharmacy near me',
    'Where is the nearest petrol station?',
  ])('offers the map for a nearby place in %j', (question) => {
    expect(
      selectToolsForTurn(
        question,
        { hasDocuments: false, webEnabled: false },
        allTools()
      ).map((offered) => offered.schema.name)
    ).toContain('open_map');
  });

  it.each([
    'Jaka jest najbliższa pełnia?',
    'Kiedy najbliższa pełnia?',
    'What is the nearest star?',
    'Which planet is closest to the Sun?',
    'When is the nearest holiday?',
    'Jaka jest najbliższa gwiazda?',
    'Kiedy jest najbliższy weekend?',
  ])('keeps the map out of %j, where nearest names no place', (question) => {
    expect(offeredFor({ text: question })).not.toContain('open_map');
  });

  it.each([
    'Najbliższa apteka',
    'nearest Starbucks',
    'What is the closest pharmacy?',
    'Jaka jest najbliższa stacja benzynowa?',
  ])('still offers the map for the place in %j', (question) => {
    expect(offeredFor({ text: question })).toContain('open_map');
  });

  it.each([
    'Kiedy jest moje najbliższe spotkanie?',
    'Co mam w kalendarzu w najbliższy piątek?',
  ])('keeps the map out of %j, where nearest means next', (question) => {
    expect(
      selectToolsForTurn(
        question,
        { hasDocuments: false, webEnabled: false },
        allTools()
      ).map((offered) => offered.schema.name)
    ).not.toContain('open_map');
  });

  it.each([
    'Odczytaj najnowszy email',
    'Przeczytaj maila od Ani',
    'Sprawdź, czy mam nowe maile',
    'Read my latest email',
    'Check my unread email from Tomasz',
  ])('offers the received messages, not a new email, for %j', (question) => {
    const offered = selectToolsForTurn(
      question,
      { hasDocuments: false, webEnabled: false },
      allTools()
    ).map((tool) => tool.schema.name);
    expect(offered).toContain('read_messages');
    expect(offered).not.toContain('send_email');
  });

  it.each([
    'Napisz maila do Ani, że przeczytałem raport',
    'Email Ania the last report',
    'Send Tomasz an email: check the latest invoice',
  ])('keeps writing an email for %j', (question) => {
    expect(
      selectToolsForTurn(
        question,
        { hasDocuments: false, webEnabled: false },
        allTools()
      ).map((tool) => tool.schema.name)
    ).toContain('send_email');
  });

  it('keeps the tools of an action the user asked for that has not happened yet', () => {
    expect(
      selectToolsForTurn(
        'मैं दस मिनट लेट हूँ',
        {
          hasDocuments: false,
          webEnabled: false,
          previousQuestion: 'टोमाश को मैसेज भेजो',
        },
        allTools()
      ).map((offered) => offered.schema.name)
    ).toContain('send_message');
  });

  it('lets an action that already happened go, so the next question starts fresh', () => {
    expect(
      selectToolsForTurn(
        'Tell me a short joke about landlords.',
        {
          hasDocuments: false,
          webEnabled: false,
          previousQuestion: 'Text Tomasz that I am late',
          previousTools: ['send_message'],
          previousToolsSucceeded: true,
        },
        allTools()
      ).map((offered) => offered.schema.name)
    ).not.toContain('send_message');
  });

  it('keeps the tools when the model ended its answer with a question', () => {
    expect(
      selectToolsForTurn(
        'Please make it about the quarterly budget review',
        {
          hasDocuments: false,
          webEnabled: false,
          previousQuestion: 'Email Tomasz',
          previousAnswerAsked: true,
        },
        allTools()
      ).map((offered) => offered.schema.name)
    ).toContain('send_email');
  });

  it('does not carry the previous action into an unrelated turn', () => {
    expect(
      offeredAfter('Tell me a short joke about landlords.', ['send_email'])
    ).toEqual([]);
    expect(
      offeredAfter('What did I mean by that, again?', ['send_email'])
    ).not.toContain('send_email');
  });
});

describe('taking back an alarm in loose words', () => {
  const afterAnAlarm = (text: string) =>
    selectToolsForTurn(
      text,
      {
        hasDocuments: false,
        webEnabled: false,
        previousQuestion: 'ustaw alarm na 16',
        previousTools: ['set_reminder'],
        previousToolsSucceeded: true,
      },
      allTools()
    ).map((tool) => tool.schema.name);

  it.each([
    'usuń go',
    'skasuj to',
    'wyłącz go',
    'jednak anuluj',
    'cofnij to',
    'delete it',
    'cancel that',
    'turn it off',
    'lösch ihn',
    'bórralo',
    'nie potrzebuję go już',
    "I don't need it anymore",
  ])('offers removing the alarm, not setting it again, for %j', (text) => {
    const offered = afterAnAlarm(text);
    expect(offered).toContain('remove_alarm');
    expect(offered).not.toContain('set_reminder');
  });

  it.each([
    'zmień go na 17',
    'przestaw na 17:30',
    'move it to 5 pm',
    'a jednak na 16:30',
    'actually make it 7',
  ])('offers removing and setting again when %j moves the alarm', (text) => {
    expect(afterAnAlarm(text)).toEqual(
      expect.arrayContaining(['remove_alarm', 'set_reminder'])
    );
  });

  it.each([
    'Usuń alarm na 7:00',
    'wyłącz budzik na 6',
    'Delete the alarm at 8',
  ])('offers removing the alarm %j names with no turn before', (text) => {
    expect(cuedToolNames(text)).toContain('remove_alarm');
  });

  it.each([
    'remind me to turn off the oven at 6',
    'remind me at 8 to cancel Netflix',
    'remind me to cancel the meeting tomorrow at 9',
    'przypomnij mi o 18 żeby wyłączyć piekarnik',
    'przypomnij mi o 9 usunąć konto',
    'obudź mnie o 7 i wyłącz światło',
    'wake me at 7 and turn off the lights',
  ])('keeps setting a reminder whose task is to undo something: %j', (text) => {
    const offered = offeredFor({ text });
    expect(offered).toContain('set_reminder');
    expect(offered).not.toContain('remove_alarm');
  });

  it.each(['usuń przypomnienie na 7:00', 'delete the reminder at 8'])(
    'still removes when %j names the reminder itself',
    (text) => {
      expect(cuedToolNames(text)).toContain('remove_alarm');
      expect(cuedToolNames(text)).not.toContain('set_reminder');
    }
  );

  it.each(['usuń go', 'wyłącz to'])(
    'offers nothing for %j when no alarm came before',
    (text) => {
      expect(
        selectToolsForTurn(
          text,
          { hasDocuments: false, webEnabled: false },
          allTools()
        ).map((tool) => tool.schema.name)
      ).not.toContain('remove_alarm');
    }
  );
});

describe('inCatalogOrder', () => {
  it('orders the whole catalog the same way whatever order it came in', () => {
    const names = (tools: ChatTool[]) => tools.map((tool) => tool.schema.name);
    const forward = inCatalogOrder(allTools());
    expect(names(inCatalogOrder([...allTools()].reverse()))).toEqual(
      names(forward)
    );
    expect(names(forward).slice(0, 3)).toEqual([
      'send_message',
      'send_email',
      'call_phone',
    ]);
  });
});

describe('loose phrasings the device run missed', () => {
  const fresh = (text: string) =>
    selectToolsForTurn(
      text,
      { hasDocuments: false, webEnabled: false },
      allTools()
    ).map((tool) => tool.schema.name);

  it('drops the date carried from an alarm set for tomorrow when the reply removes it', () => {
    const offered = selectToolsForTurn(
      'usun go',
      {
        hasDocuments: false,
        webEnabled: false,
        previousQuestion: 'obudź mnie jutro o 6',
        previousTools: ['set_reminder'],
        previousToolsSucceeded: true,
      },
      allTools()
    ).map((tool) => tool.schema.name);
    expect(offered).toEqual(['remove_alarm']);
  });

  it.each([
    'jutro coś mam?',
    'mam coś pojutrze?',
    'kiedy mam dentystę?',
    'anything tomorrow?',
  ])('reads the calendar for %j', (text) => {
    expect(fresh(text)).toContain('read_calendar');
  });

  it.each([
    ['dzwoń do Ani', 'call_phone'],
    ['llama a mamá', 'call_phone'],
    ['odpisz jej że ok', 'send_message'],
    ['schreib Tomasz, dass ich später komme', 'send_message'],
    ['jaki mail ma Tomek?', 'find_contact'],
    ['o czym gadaliśmy o Rzymie?', 'search_conversations'],
    ['kto wygrał ostatni mundial', 'web_search'],
    ['who won the last world cup', 'web_search'],
    ['jakie mam plany na jutro?', 'read_calendar'],
    ['dodaj wydarzenie', 'add_calendar_event'],
    ['dopisz do kontaktów Ewę Wiśniewską 605 111 222', 'add_contact'],
    ['czy ktoś do mnie pisał?', 'read_messages'],
    ['réveille-moi à 7h', 'set_reminder'],
    ['chcę posłuchać jazzu', 'play_music'],
    ['wejdź na wikipedia.org', 'open_link'],
    ['jaki jest kurs euro dzisiaj', 'web_search'],
    ['jak wygląda mój jutrzejszy dzień?', 'read_calendar'],
    ['kiedy jest kolacja z Anią?', 'read_calendar'],
    ['jaki jest e-mail Ani?', 'find_contact'],
    ['zaprowadź mnie na Plac Zbawiciela', 'open_map'],
    ['co ustaliliśmy o Rzymie?', 'search_conversations'],
  ])('offers %j the tool it asks for', (text, tool) => {
    expect(cuedToolNames(text)).toContain(tool);
  });

  it('keeps writing the message when the reply only gives its body', () => {
    const offered = selectToolsForTurn(
      'że spotkanie jest przesunięte',
      {
        hasDocuments: false,
        webEnabled: false,
        previousQuestion: 'napisz do Tomka',
        previousTools: ['send_message'],
      },
      allTools()
    ).map((tool) => tool.schema.name);
    expect(offered).toEqual(['send_message']);
  });

  const afterAlarm = (text: string, previousTools: string[]) =>
    selectToolsForTurn(
      text,
      {
        hasDocuments: false,
        webEnabled: false,
        previousQuestion: 'alarm na 21',
        previousTools,
        previousToolsSucceeded: true,
      },
      allTools()
    ).map((tool) => tool.schema.name);

  it('removes the alarm when told to throw it away', () => {
    expect(afterAlarm('wywal go', ['set_reminder'])).toEqual(['remove_alarm']);
  });

  it('moves the alarm, not a calendar event, when the reply points back at it', () => {
    const offered = afterAlarm('przesuń go na 21:30', ['set_reminder']);
    expect(offered).toEqual(
      expect.arrayContaining(['set_reminder', 'remove_alarm'])
    );
    expect(offered).not.toContain('edit_calendar_event');
  });

  it('still moves a named event right after an alarm', () => {
    expect(afterAlarm('przesuń dentystę na 15', ['set_reminder'])).toContain(
      'edit_calendar_event'
    );
  });

  it.each([
    ['ustw alrm na 7', 'set_reminder'],
    ['budizk na 6', 'set_reminder'],
    ['zadzwń do mamy', 'call_phone'],
    ['wylsij smsa do Ani', 'send_message'],
    ['minutink 5 min', 'set_timer'],
  ])('forgives one typo in %j', (text, tool) => {
    expect(cuedToolNames(text)).toContain(tool);
  });

  it.each(['napisz wiersz o kocie', 'ala ma kota', 'zadanie domowe'])(
    'reads no action into %j',
    (text) => {
      expect(cuedToolNames(text)).not.toContain('send_message');
      expect(cuedToolNames(text)).not.toContain('call_phone');
      expect(cuedToolNames(text)).not.toContain('set_reminder');
    }
  );
});
