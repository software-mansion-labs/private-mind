import { MAX_TOOLS_PER_TURN } from '../../constants/tool-calling';
import { foldForMatching } from '../queryTerms';
import type { ChatTool } from './chatTools';

export interface ToolTurnState {
  hasDocuments: boolean;
  webEnabled: boolean;
  previousTools?: string[];
  previousQuestion?: string;
  previousAnswerAsked?: boolean;
  previousOffer?: string;
  previousToolsUnfinished?: boolean;
  previousToolsSucceeded?: boolean;
  webOnRequest?: boolean;
}

const ACTION_TOOLS: ReadonlySet<string> = new Set<ToolName>([
  'set_timer',
  'set_reminder',
  'remove_alarm',
  'copy_to_clipboard',
  'open_link',
  'open_map',
  'play_music',
  'set_flashlight',
  'open_app',
  'add_calendar_event',
  'edit_calendar_event',
  'send_message',
  'send_email',
  'call_phone',
  'add_contact',
]);

const askedForAnActionThatDidNotHappen = (state: ToolTurnState) =>
  !state.previousToolsSucceeded &&
  !!state.previousQuestion &&
  [...cuedToolNames(state.previousQuestion)].some((name) =>
    ACTION_TOOLS.has(name)
  );

const SHORT_REPLY_MAX_WORDS = 4;

const isShortReply = (question: string) =>
  question.trim().split(/\s+/).filter(Boolean).length <= SHORT_REPLY_MAX_WORDS;

const LOOSE_REPLY_MAX_WORDS = 8;

const BACK_REFERENCES = [
  'go',
  'ja',
  'je',
  'to',
  'tego',
  'it',
  'that',
  'them',
  'ihn',
  'sie',
  'es',
  'das',
  'lo',
  'la',
  'eso',
  'le',
  'उसे',
  'इसे',
];

const REFERS_BACK = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}])(?:${BACK_REFERENCES.join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
  'u'
);

const refersBackLoosely = (question: string) =>
  question.trim().split(/\s+/).filter(Boolean).length <=
    LOOSE_REPLY_MAX_WORDS && REFERS_BACK.test(foldForMatching(question));

const continuesTheLastTurn = (question: string, state: ToolTurnState) =>
  !!(state.previousQuestion || state.previousTools?.length) &&
  (isShortReply(question) ||
    refersBackLoosely(question) ||
    !!state.previousAnswerAsked ||
    !!state.previousToolsUnfinished ||
    askedForAnActionThatDidNotHappen(state));

type ToolName =
  | 'get_current_datetime'
  | 'calculate'
  | 'get_device_status'
  | 'web_search'
  | 'search_documents'
  | 'search_conversations'
  | 'convert_units'
  | 'set_timer'
  | 'set_reminder'
  | 'remove_alarm'
  | 'copy_to_clipboard'
  | 'open_link'
  | 'open_map'
  | 'play_music'
  | 'set_flashlight'
  | 'open_app'
  | 'read_calendar'
  | 'add_calendar_event'
  | 'edit_calendar_event'
  | 'find_contact'
  | 'read_messages'
  | 'send_message'
  | 'send_email'
  | 'call_phone'
  | 'add_contact';

const TOOL_ORDER: ToolName[] = [
  'send_message',
  'send_email',
  'call_phone',
  'add_contact',
  'add_calendar_event',
  'edit_calendar_event',
  'set_timer',
  'remove_alarm',
  'set_reminder',
  'play_music',
  'set_flashlight',
  'copy_to_clipboard',
  'open_map',
  'open_link',
  'open_app',
  'search_documents',
  'read_calendar',
  'read_messages',
  'find_contact',
  'web_search',
  'search_conversations',
  'convert_units',
  'get_device_status',
  'calculate',
  'get_current_datetime',
];

const catalogRank = (tool: ChatTool): number => {
  const rank = TOOL_ORDER.indexOf(tool.schema.name as ToolName);
  return rank < 0 ? TOOL_ORDER.length : rank;
};

export const inCatalogOrder = (tools: ChatTool[]): ChatTool[] =>
  [...tools].sort((a, b) => catalogRank(a) - catalogRank(b));

const STATE_GATED: ReadonlySet<ToolName> = new Set([
  'web_search',
  'search_documents',
]);

const SCORE = { actionCue: 3, infoCue: 2, chatState: 2 } as const;

const CUES: Record<ToolName, string[]> = {
  get_current_datetime: [
    'today',
    'date',
    'day',
    'time ',
    'time?',
    'time.',
    'time,',
    'now',
    'tonight',
    'tomorrow',
    'yesterday',
    'week',
    'month',
    'year',
    'christmas',
    'midnight',
    'until',
    "o'clock",
    'dzis',
    'data',
    'dzien',
    'dnia',
    'dni',
    'godzin',
    'teraz',
    'jutro',
    'wczoraj',
    'tydzien',
    'tygodni',
    'miesiac',
    'rok',
    'roku',
    'swiat',
    'polnoc',
    'do konca',
    'heute',
    'datum',
    'uhr',
    'jetzt',
    'morgen',
    'tag',
    'hoy',
    'fecha',
    'hora',
    'ahora',
    'aujourd',
    'heure',
    'आज',
    'तारीख',
    'समय',
    'बजे',
    'अभी',
    'दिन',
    'सप्ताह',
    'महीन',
    'साल',
    'آج',
    'تاریخ',
    'وقت',
  ],
  calculate: [
    'how many',
    'ile ',
    'wie viele',
    'cuantos',
    'कितने',
    'plus',
    'minus',
    'times',
    'divide',
    'multiply',
    'percent',
    'sum of',
    'the sum',
    'sum up',
    'average',
    'split',
    'calculate',
    'how much is',
    'square root',
    'razy',
    'podziel',
    'procent',
    'suma',
    'sredni',
    'dodaj',
    'odejmij',
    'policz',
    'oblicz',
    'ile to',
    'mal',
    'geteilt',
    'prozent',
    'rechne',
    'por ciento',
    'dividido',
    'गुणा',
    'भाग',
    'घटा',
    'प्रतिशत',
    'कितना होता',
    'हिसाब',
  ],
  get_device_status: [
    'battery',
    'charging',
    'charged',
    'storage',
    'free space',
    'disk',
    'bateri',
    'ladowa',
    'laduje',
    'pamiec',
    'miejsc',
    'akku',
    'speicher',
    'bateria',
    'almacenamiento',
    'बैटरी',
    'चार्ज',
    'स्टोरेज',
    'जगह',
    'low on power',
    'power left',
  ],
  web_search: [
    'search',
    'look up',
    'latest',
    'news',
    'weather',
    'current',
    'who won',
    'price',
    'wyszukaj',
    'znajdz',
    'najnowsz',
    'wiadomosc',
    'pogod',
    'kto wygral',
    'kurs euro',
    'kurs dolar',
    'kurs walut',
    'exchange rate',
    'aktualn',
    'obecn',
    'cena',
    'suche',
    'wetter',
    'aktuell',
    'buscar',
    'clima',
    'खोज',
    'मौसम',
    'खबर',
    'ताज़ा',
    'वर्तमान',
  ],
  search_documents: [
    'document',
    'file',
    'pdf',
    'attachment',
    'contract',
    'report',
    'dokument',
    'plik',
    'umow',
    'raport',
    'zalacz',
    'datei',
    'vertrag',
    'documento',
    'archivo',
    'दस्तावेज़',
    'फ़ाइल',
    'फाइल',
  ],
  search_conversations: [
    'earlier',
    'before',
    'last time',
    'previous',
    'we talked',
    'we discussed',
    'i told you',
    'i said',
    'remember',
    'mentioned',
    'other chat',
    'wczesniej',
    'poprzedni',
    'ostatnio',
    'rozmawial',
    'gadal',
    'ustalil',
    'uzgodnil',
    'mowil',
    'pisal',
    'pamietasz',
    'wspomin',
    'frueher',
    'letztes mal',
    'erinnerst',
    'antes',
    'recuerdas',
    'पहले',
    'पिछली',
    'याद है',
    'बताया था',
    'last week',
    'last month',
    'you recommended',
    'you told me',
  ],
  convert_units: [
    'convert',
    'in miles',
    'in km',
    'kilomet',
    'mile',
    'kg',
    'pound',
    'lb',
    'ounce',
    'feet',
    'foot',
    'inch',
    'celsius',
    'fahrenheit',
    'kelvin',
    'liter',
    'litre',
    'gallon',
    'cup',
    'mph',
    'km/h',
    'acre',
    'hectare',
    'euro',
    'dollar',
    'zloty',
    'pln',
    'eur',
    'usd',
    'gbp',
    'rupee',
    'przelicz',
    'zamien',
    'mil',
    'funt',
    'stop',
    'cali',
    'litr',
    'galon',
    'stopni',
    'umrechnen',
    'convertir',
    'बदल',
    'किलोमीटर',
    'मील',
    'किलो',
    'पाउंड',
    'डिग्री',
    'रुपये',
    'डॉलर',
    'कप',
    'मिलीलीटर',
    'लीटर',
    'सेल्सियस',
    'फ़ारेनहाइट',
  ],
  read_calendar: [
    'calendar',
    'schedule',
    'agenda',
    'meeting',
    'appointment',
    'busy',
    'free time',
    'am i free',
    'what do i have',
    'do i have',
    'when is my',
    "when's my",
    'anything today',
    'anything tomorrow',
    'anything on',
    'kalendarz',
    'kalendarzu',
    'spotkani',
    'terminarz',
    'wizyt',
    'zajet',
    'wolne',
    'wolny',
    'wolna',
    'co mam',
    'cos mam',
    'mam cos',
    'kiedy mam',
    'kiedy jest',
    'o ktorej mam',
    'mam jutro',
    'mam dzis',
    'moj dzien',
    'jutrzejszy dzien',
    'dzisiejszy dzien',
    'my day',
    'plany',
    'wydarzeni',
    'termin',
    'kalender',
    'termine',
    'calendario',
    'agenda',
    'reunion',
    'कैलेंडर',
    'मीटिंग',
    'शेड्यूल',
    'अपॉइंटमेंट',
  ],
  edit_calendar_event: [
    'reschedule',
    'postpone',
    'move my',
    'move the',
    'move it',
    'push back',
    'rename the',
    'rename my',
    'rename today',
    'rename tomorrow',
    'change the time',
    'przesuń',
    'przełóż',
    'przenieś',
    'zmień godzinę',
    'zmień termin',
    'zmień nazwę',
    'verschieb',
    'umbenennen',
    'reprograma',
    'aplaza',
    'mueve',
    'cambia la hora',
    'खिसका',
    'टाल',
    'शिफ्ट',
    'समय बदल',
  ],
  add_calendar_event: [
    'add to my calendar',
    'add to calendar',
    'to my calendar',
    'to the calendar',
    'put in my calendar',
    'schedule a',
    'create an event',
    'new event',
    'dodaj wydarzeni',
    'nowe wydarzeni',
    'dodaj do kalendarza',
    'do kalendarza',
    'wpisz do kalendarza',
    'zapisz w kalendarzu',
    'zaplanuj',
    'umow',
    'in den kalender',
    'eintragen',
    'agrega',
    'anade',
    'कैलेंडर में',
    'जोड़',
  ],
  find_contact: [
    'contact',
    'phone number',
    "'s number",
    'email address',
    'kontakt',
    'numer',
    'telefon do',
    'adres email',
    'adres e-mail',
    'mail do',
    'mail ma',
    'jaki mail',
    'jaki e-mail',
    'jaki jest mail',
    'jaki jest e-mail',
    'jaki ma mail',
    'maila ma',
    'nummer',
    'numero',
    'contacto',
    'नंबर',
    'संपर्क',
  ],
  read_messages: [
    'messages',
    'texts',
    'texted',
    'text me',
    'sms',
    'inbox',
    'unread',
    'whatsapp',
    'messenger',
    'telegram',
    'wiadomosc',
    'esemes',
    'przyszlo',
    'nachricht',
    'mensaje',
    'संदेश',
    'मैसेज',
    'एसएमएस',
    'व्हाट्सएप',
  ],
  send_message: [
    'text ',
    'sms',
    'message',
    'napisz do',
    'odpisz',
    'wyslij',
    'esemes',
    'wiadomosc',
    'daj znac',
    'przekaz',
    'nachricht',
    'mensaje',
    'मैसेज',
    'संदेश',
    'एसएमएस',
    'भेज',
  ],
  send_email: ['email', 'e-mail', 'mail', 'maila', 'mejla', 'correo', 'ईमेल'],
  call_phone: [
    'call ',
    'call.',
    'a call',
    'dial',
    'ring ',
    'zadzwon',
    'dzwon do',
    'oddzwon',
    'polacz',
    'wybierz numer',
    'anrufen',
    'llamar',
    'llama a',
    'कॉल',
    'फ़ोन',
    'फोन',
  ],
  add_contact: [
    'add contact',
    'add a contact',
    'new contact',
    'save contact',
    'save the number',
    'save his number',
    'save her number',
    'to my contacts',
    'to contacts',
    'dodaj kontakt',
    'dodaj do kontaktow',
    'do kontaktow',
    'nowy kontakt',
    'zapisz kontakt',
    'zapisz numer',
    'zapisz jego numer',
    'zapisz jej numer',
    'kontakt hinzufugen',
    'agregar contacto',
    'guardar contacto',
    'संपर्क जोड़',
  ],
  set_timer: [
    'timer',
    'countdown',
    'minutnik',
    'odlicz',
    'temporizador',
    'टाइमर',
  ],
  remove_alarm: [
    'delete the alarm',
    'remove the alarm',
    'cancel the alarm',
    'turn off the alarm',
    'usun alarm',
    'usun budzik',
    'skasuj alarm',
    'skasuj budzik',
    'wylacz alarm',
    'wylacz budzik',
    'anuluj alarm',
    'wecker loschen',
    'alarm loschen',
    'borra la alarma',
    'quita la alarma',
    'अलार्म हटा',
  ],
  set_reminder: [
    'remind',
    'reminder',
    'alarm',
    'wake me',
    'przypomnij',
    'przypomnieni',
    'budzik',
    'obudz',
    'reveil',
    'erinner',
    'wecker',
    'recuerda',
    'recordatorio',
    'याद दिला',
    'रिमाइंडर',
    'अलार्म',
  ],
  play_music: [
    'play ',
    'music',
    'song',
    'playlist',
    'album',
    'spotify',
    'youtube music',
    'yt music',
    'apple music',
    'pusc',
    'zagraj',
    'odtworz',
    'muzyk',
    'posluch',
    'piosenk',
    'utwor',
    'playliste',
    'spiel',
    'musik',
    'lied',
    'reproduce',
    'pon musica',
    'cancion',
    'गाना',
    'गाने',
    'बजाओ',
    'संगीत',
    'म्यूज़िक',
  ],
  set_flashlight: [
    'flashlight',
    'torch',
    'latark',
    'taschenlampe',
    'linterna',
    'टॉर्च',
    'फ्लैशलाइट',
  ],
  open_app: [
    'open',
    'launch',
    'app ',
    'app.',
    'otworz',
    'uruchom',
    'wlacz',
    'aplikacj',
    'offne',
    'abrir',
    'खोलो',
    'खोलें',
    'ऐप',
  ],
  copy_to_clipboard: [
    'copy',
    'clipboard',
    'skopiuj',
    'kopiuj',
    'schowek',
    'kopier',
    'zwischenablage',
    'copia',
    'कॉपी',
  ],
  open_link: [
    'open',
    'link',
    'website',
    'url',
    'http',
    'www',
    'go to',
    'otworz',
    'wejdz na',
    'strone',
    'strona',
    'witryn',
    'offne',
    'webseite',
    'abrir',
    'enlace',
    'खोलो',
    'खोलें',
    'लिंक',
    'वेबसाइट',
  ],
  open_map: [
    'map',
    'directions',
    'navigate',
    'route',
    'where is',
    'how do i get',
    'mapa',
    'mapie',
    'nawigu',
    'trasa',
    'trase',
    'dojazd',
    'dojechac',
    'gdzie jest',
    'zaprowadz',
    'prowadz do',
    'take me to',
    'karte',
    'navigier',
    'como llegar',
    'नक्श',
    'मैप',
    'रास्ता',
    'कहाँ है',
  ],
};

const QUESTION_OPENERS = [
  'how',
  'what',
  'why',
  'who',
  'which',
  'whose',
  'is it',
  'is there',
  'are there',
  'does',
  'jak',
  'co to',
  'co oznacza',
  'czym',
  'dlaczego',
  'czemu',
  'kto',
  'po co',
  'wie',
  'was',
  'warum',
  'wer',
  'como',
  'que',
  'por que',
  'quien',
];
const QUESTION_WORDS_ANYWHERE = [
  'कैसे',
  'क्यों',
  'किसने',
  'किसका',
  'किसकी',
  'किसके',
  'कौन',
];
const DIRECTIONS_REQUESTS = [
  'how do i get to',
  'how can i get to',
  'how to get to',
  'jak dojechac',
  'jak dojsc',
  'jak trafic',
  'wie komme ich',
  'como llego',
  'como llegar',
];

const NEARBY_PLACE_CUES = [
  'near me',
  'nearby',
  'nearest',
  'closest',
  'around here',
  'w poblizu',
  'w okolicy',
  'niedaleko mnie',
  'in der nahe',
  'in meiner nahe',
  'cerca de mi',
  'mas cercano',
  'mas cercana',
  'आसपास',
  'नज़दीक',
  'नजदीक',
];

const NEAREST_IN_SPACE_OR_TIME = ['najblizsz'];

const MAIL_WORDS = [
  'mail',
  'maila',
  'maile',
  'maili',
  'email',
  'e-mail',
  'mejl',
  'correo',
  'ईमेल',
];

const READING_WORDS = [
  'read ',
  'check',
  'show',
  'latest',
  'unread',
  'odczytaj',
  'przeczytaj',
  'sprawdz',
  'pokaz',
  'najnowsz',
  'czy mam',
  'lies',
  'zeig',
  'neueste',
  'lee',
  'ultimo',
  'पढ़',
];

const WRITING_WORDS = [
  'write',
  'send',
  'draft',
  'reply',
  'napisz',
  'wyslij',
  'odpisz',
  'schreib',
  'escribe',
  'envia',
  'भेज',
  'लिख',
];

const GREETINGS = ['dzien dobry', 'guten tag', 'good day', 'शुभ दिन'];

const CORRECTION_CUES = [
  'meant',
  'instead',
  'actually',
  'make it',
  'change it',
  'change the',
  'again',
  'sorry',
  'rather',
  'correction',
  'jednak',
  'zmien',
  'popraw',
  'mialem na mysli',
  'mialam na mysli',
  'chodzilo mi',
  'zamiast',
  'przepraszam',
  'jeszcze raz',
  'raczej',
  'stattdessen',
  'eigentlich',
  'nochmal',
  'ich meinte',
  'en vez',
  'quise decir',
  'otra vez',
  'बल्कि',
  'फिर से',
  'मेरा मतलब',
];

const NAMES_A_PERSON =
  /^[\s\p{P}]*(?:[Ww]ho\s+is|[Ww]ho's|[Kk]to\s+to(?:\s+jest)?|[Kk]im\s+jest|[Ww]er\s+ist|[Qq]ui[eé]n\s+es)\s+\p{Lu}/u;

const PUTS_IN_CALENDAR =
  /(?<![\p{L}\p{M}\p{N}])(?:put|add|set|create|make|schedule|book|save|note|enter|pop|wpisz|zapisz|dodaj|wstaw|umiesc)(?![\p{L}\p{M}\p{N}])[^.?!]{0,50}?(?<![\p{L}\p{M}\p{N}])(?:in|on|into|to|w|do)\s+(?:(?:my|the|moim|mi)\s+)?(?:calendar|kalendarz)/u;

const OPENS_WITH_BOOKING_VERB =
  /^[\s\p{P}]*(?:add|schedule|book|put|plan|arrange|set up|dodaj|zapisz|wpisz|zaplanuj|umow)(?![\p{L}\p{M}\p{N}])/u;

const NAMES_A_DAY_OR_HOUR =
  /(?<![\p{L}\p{M}\p{N}])(?:on\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?|at\s+\d{1,2}(?::\d{2})?|\d{1,2}(?::\d{2})?\s*(?:am|pm)|tomorrow|tonight|today|next\s+(?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|monday|tuesday|wednesday|thursday|friday|saturday|sunday|o\s+\d{1,2}|jutro|pojutrze|dzis|w\s+(?:poniedzialek|wtorek|srode|czwartek|piatek|sobote|niedziele)|\d{1,2}\s+(?:stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia))(?![\p{L}\p{M}\p{N}])/u;

const NAMES_A_LATER_DAY =
  /(?<![\p{L}\p{M}\p{N}])(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|next\s+(?:week|month)|day after tomorrow|on\s+(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?|pojutrze|w\s+(?:poniedzialek|wtorek|srode|czwartek|piatek|sobote|niedziele)|w\s+przyszl\p{L}*|za\s+(?:tydzien|miesiac|\d+\s+dni)|\d{1,2}\s+(?:stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia)|\d{4}-\d{1,2}-\d{1,2})(?![\p{L}\p{M}\p{N}])/u;

const DATE_OR_CLOCK = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}:\d{2}\b/gu;
const MESSAGE_TO_SOMEONE =
  /(?<![\p{L}\p{M}\p{N}])(?:napisz|schreib\p{L}*)\s+\p{L}+\s*,?\s+(?:ze|dass)\b/u;
const ASKS_WHAT_SOMEONE_WROTE =
  /(?<![\p{L}\p{M}\p{N}])(?:(?:did|has|have)\s+\p{L}+(?:\s+\p{L}+)?\s+(?:write|written|send|sent)|(?:co|czy)\s+(?:\p{L}+\s+){0,3}(?:na|od)?pisal\p{L}*|(?:na|od)?pisal\p{L}*\s+(?:mi|do\s+mnie))(?![\p{L}\p{M}\p{N}])/u;
const ARITHMETIC = /\d\s*[-+*/x×÷^]\s*\d|\d\s*%|\d\s*procent/u;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const cuePattern = (cues: string[]): RegExp =>
  new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${cues
      .map((cue) => foldForMatching(cue).replace(ESCAPE, '\\$&'))
      .join('|')})`,
    'u'
  );

const CUE_PATTERNS = Object.fromEntries(
  Object.entries(CUES).map(([name, cues]) => [name, cuePattern(cues)])
) as Record<ToolName, RegExp>;

const OPENS_WITH_QUESTION_WORD = new RegExp(
  `^[\\s\\p{P}]*(?:${QUESTION_OPENERS.map((word) =>
    foldForMatching(word).replace(ESCAPE, '\\$&')
  ).join('|')})(?![\\p{L}\\p{M}\\p{N}])`,
  'u'
);
const HAS_QUESTION_WORD = cuePattern(QUESTION_WORDS_ANYWHERE);
const GREETING = new RegExp(cuePattern(GREETINGS).source, 'gu');
const ASKS_FOR_DIRECTIONS = cuePattern(DIRECTIONS_REQUESTS);
const ASKS_FOR_A_NEARBY_PLACE = cuePattern(NEARBY_PLACE_CUES);
const SAYS_NEAREST = cuePattern(NEAREST_IN_SPACE_OR_TIME);
const NAMES_MAIL = cuePattern(MAIL_WORDS);
const ASKS_TO_READ = cuePattern(READING_WORDS);
const ASKS_TO_WRITE = cuePattern(WRITING_WORDS);

const asksToReadMail = (folded: string): boolean =>
  NAMES_MAIL.test(folded) &&
  ASKS_TO_READ.test(folded) &&
  !ASKS_TO_WRITE.test(folded);

const NEAREST_OF_A_KIND = cuePattern(['nearest', 'closest']);
const ASKS_WHEN =
  /(?<![\p{L}\p{M}\p{N}])(?:when|kiedy|wann|cuando)(?![\p{L}\p{M}\p{N}])/u;
const NAMES_THE_SKY_OR_THE_CALENDAR =
  /(?<![\p{L}\p{M}\p{N}])(?:stars?|planets?|galax(?:y|ies)|moon|eclipse|holidays?|weekend|future|(?:pelni|gwiazd|planet|galaktyk|ksiezyc|zacmieni|swiet[oa]|przyszlos)\p{L}*)(?![\p{L}\p{M}\p{N}])/u;

const nearestOfSomethingThatIsNoPlace = (folded: string): boolean =>
  (NEAREST_OF_A_KIND.test(folded) || SAYS_NEAREST.test(folded)) &&
  (ASKS_WHEN.test(folded) || NAMES_THE_SKY_OR_THE_CALENDAR.test(folded));

const looksForANearbyPlace = (folded: string, cued: Set<string>): boolean => {
  if (nearestOfSomethingThatIsNoPlace(folded)) return false;
  return (
    ASKS_FOR_A_NEARBY_PLACE.test(folded) ||
    (SAYS_NEAREST.test(folded) &&
      !cued.has('read_calendar') &&
      !cued.has('add_calendar_event'))
  );
};
const CORRECTS_PREVIOUS_TURN = cuePattern(CORRECTION_CUES);

const UNDO_CUES = [
  'usun',
  'wywal',
  'wyrzuc',
  'skasuj',
  'kasuj',
  'anuluj',
  'cofnij',
  'wylacz',
  'odwolaj',
  'delete',
  'remove',
  'cancel',
  'undo',
  'turn off',
  'turn it off',
  'switch off',
  'get rid',
  'nie potrzebuje',
  'niepotrzebn',
  "don't need",
  'dont need',
  'no longer need',
  'losch',
  'entfern',
  'stornier',
  'borra',
  'elimina',
  'cancela',
  'quita',
  'apaga',
  'supprim',
  'annul',
  'enleve',
  'हटा',
  'रद्द',
  'बंद',
];

const SET_AGAIN_CUES = ['ustaw', 'nastaw', 'set ', 'stell', 'pon ', 'mets'];

const MOVE_CUES = [
  'przestaw',
  'przesun',
  'zmien',
  'move',
  'change',
  'reschedule',
  'verschieb',
  'cambia',
  'deplace',
  'बदल',
];

const REMIND_OR_WAKE_REQUESTS = [
  'przypomnij',
  'obudz',
  'remind me',
  'wake me',
  'erinnere mich',
  'weck mich',
  'recuerdame',
  'despiertame',
  'rappelle moi',
  'reveille moi',
];

const UNDOES = cuePattern(UNDO_CUES);
const ASKS_TO_BE_REMINDED = cuePattern(REMIND_OR_WAKE_REQUESTS);
const SETS_AGAIN = cuePattern(SET_AGAIN_CUES);
const MOVES = cuePattern(MOVE_CUES);

const NAMES_AN_HOUR = /\d/u;

const correctsTheTime = (folded: string): boolean =>
  CORRECTS_PREVIOUS_TURN.test(folded) && NAMES_AN_HOUR.test(folded);

const takeBackAnAlarm = (folded: string, cued: Set<string>) => {
  if (!cued.has('set_reminder')) return;
  const undoes = UNDOES.test(folded) && !ASKS_TO_BE_REMINDED.test(folded);
  const moves = MOVES.test(folded) || correctsTheTime(folded);
  if (!undoes && !moves) return;
  cued.add('remove_alarm');
  if (moves || SETS_AGAIN.test(folded)) return;
  cued.delete('set_reminder');
  cued.delete('get_current_datetime');
};

const CALENDAR_TOOLS = [
  'read_calendar',
  'add_calendar_event',
  'edit_calendar_event',
];
const POINTS_BACK =
  /(?<![\p{L}\p{M}\p{N}])(?:go|to|ja|it|ihn|es|lo|la)(?![\p{L}\p{M}\p{N}])/u;

const keepTheAlarmInFocus = (
  folded: string,
  previousTools: readonly string[] | undefined,
  cued: Set<string>
) => {
  if (!previousTools?.includes('set_reminder')) return;
  if (previousTools.some((name) => CALENDAR_TOOLS.includes(name))) return;
  if (!POINTS_BACK.test(folded)) return;
  cued.delete('edit_calendar_event');
};

const MESSAGE_TOOLS: ToolName[] = ['send_message', 'send_email'];
const OPENS_WITH_MESSAGE_BODY =
  /^[\s\p{P}]*(?:ze|that|dass|que)(?![\p{L}\p{M}\p{N}])/u;

const supplyMessageBody = (
  folded: string,
  previousTools: string[] | undefined,
  cued: Set<string>
) => {
  const writing = MESSAGE_TOOLS.filter((name) => previousTools?.includes(name));
  if (writing.length === 0 || !OPENS_WITH_MESSAGE_BODY.test(folded)) return;
  cued.clear();
  for (const name of writing) cued.add(name);
};

const asksToBookWithoutNamingCalendar = (folded: string): boolean =>
  OPENS_WITH_BOOKING_VERB.test(folded) && NAMES_A_DAY_OR_HOUR.test(folded);

export const asksAboutRatherThanRequests = (question: string): boolean => {
  const folded = foldForMatching(question);
  if (ASKS_FOR_DIRECTIONS.test(folded)) return false;
  if (looksForANearbyPlace(folded, cuedToolNames(question))) return false;
  return (
    OPENS_WITH_QUESTION_WORD.test(folded) || HAS_QUESTION_WORD.test(folded)
  );
};

const TYPO_TOLERANT_CUES: [ToolName, string[]][] = [
  ['set_reminder', ['alarm', 'budzik', 'przypomnij', 'obudz']],
  ['set_timer', ['minutnik']],
  ['call_phone', ['zadzwon']],
  ['send_message', ['wyslij']],
];
const SHORTEST_WORD_FOR_A_TYPO = 4;

const withinOneEdit = (word: string, cue: string): boolean => {
  if (Math.abs(word.length - cue.length) > 1) return false;
  let i = 0;
  while (i < word.length && i < cue.length && word[i] === cue[i]) i++;
  const rest = (a: number, b: number) => word.slice(a) === cue.slice(b);
  return (
    rest(i + 1, i + 1) ||
    rest(i, i + 1) ||
    rest(i + 1, i) ||
    (word[i] === cue[i + 1] && word[i + 1] === cue[i] && rest(i + 2, i + 2))
  );
};

const misspelledCues = (folded: string): ToolName[] => {
  const words = (folded.match(/\p{L}+/gu) ?? []).filter(
    (word) => word.length >= SHORTEST_WORD_FOR_A_TYPO
  );
  return TYPO_TOLERANT_CUES.filter(([, cues]) =>
    words.some((word) => cues.some((cue) => withinOneEdit(word, cue)))
  ).map(([name]) => name);
};

export const cuedToolNames = (question: string): Set<string> => {
  const folded = foldForMatching(question).replace(GREETING, ' ');
  const cued = new Set<string>(
    TOOL_ORDER.filter((name) => CUE_PATTERNS[name].test(folded))
  );
  if (ARITHMETIC.test(folded.replace(DATE_OR_CLOCK, ' '))) {
    cued.add('calculate');
  }
  for (const name of misspelledCues(folded)) cued.add(name);
  if (MESSAGE_TO_SOMEONE.test(folded)) cued.add('send_message');
  if (ASKS_WHAT_SOMEONE_WROTE.test(folded)) cued.add('read_messages');
  if (NAMES_A_PERSON.test(question)) cued.add('find_contact');
  if (cued.has('set_reminder') && NAMES_A_LATER_DAY.test(folded)) {
    cued.add('add_calendar_event');
  }
  if (
    PUTS_IN_CALENDAR.test(folded) ||
    asksToBookWithoutNamingCalendar(folded)
  ) {
    cued.add('add_calendar_event');
  }
  if (looksForANearbyPlace(folded, cued)) cued.add('open_map');
  if (asksToReadMail(folded)) {
    cued.add('read_messages');
    cued.delete('send_email');
  }
  takeBackAnAlarm(folded, cued);
  return cued;
};

const stateOffers = (name: string, state: ToolTurnState): boolean =>
  (name === 'search_documents' && state.hasDocuments) ||
  (name === 'web_search' && state.webEnabled);

const scoreOf = (
  tool: ChatTool,
  cued: Set<string>,
  state: ToolTurnState,
  isQuestion: boolean
): number => {
  const name = tool.schema.name;
  if (tool.kind === 'action' && isQuestion) return 0;
  const askedForTheWeb =
    name === 'web_search' && !!state.webOnRequest && cued.has(name);
  if (
    STATE_GATED.has(name as ToolName) &&
    !stateOffers(name, state) &&
    !askedForTheWeb
  ) {
    return 0;
  }
  if (cued.has(name)) {
    return tool.kind === 'action' ? SCORE.actionCue : SCORE.infoCue;
  }
  if (tool.kind === 'action') return 0;
  return stateOffers(name, state) ? SCORE.chatState : 0;
};

const orderOf = (tool: ChatTool): number => {
  const index = TOOL_ORDER.indexOf(tool.schema.name as ToolName);
  return index === -1 ? TOOL_ORDER.length : index;
};

export const selectToolsForTurn = (
  question: string,
  state: ToolTurnState,
  available: ChatTool[]
): ChatTool[] => {
  const cued = cuedToolNames(question);
  const answersTheLastTurn = continuesTheLastTurn(question, state);
  if (
    answersTheLastTurn ||
    CORRECTS_PREVIOUS_TURN.test(foldForMatching(question))
  ) {
    for (const name of state.previousTools ?? []) cued.add(name);
  }
  if (answersTheLastTurn && state.previousQuestion) {
    for (const name of cuedToolNames(state.previousQuestion)) cued.add(name);
  }
  if (answersTheLastTurn && state.previousOffer) {
    for (const name of cuedToolNames(state.previousOffer)) cued.add(name);
  }
  takeBackAnAlarm(foldForMatching(question), cued);
  supplyMessageBody(foldForMatching(question), state.previousTools, cued);
  keepTheAlarmInFocus(foldForMatching(question), state.previousTools, cued);
  const isQuestion = asksAboutRatherThanRequests(question);
  return available
    .map((tool) => ({ tool, score: scoreOf(tool, cued, state, isQuestion) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || orderOf(a.tool) - orderOf(b.tool))
    .slice(0, MAX_TOOLS_PER_TURN)
    .map(({ tool }) => tool);
};
