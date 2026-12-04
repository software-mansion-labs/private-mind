import { MAX_TOOLS_PER_TURN } from '../../constants/tool-calling';
import { foldForMatching } from '../queryTerms';
import type { ChatTool } from './chatTools';

export interface ToolTurnState {
  hasDocuments: boolean;
  webEnabled: boolean;
}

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
  | 'copy_to_clipboard'
  | 'open_link'
  | 'open_map'
  | 'read_calendar'
  | 'add_calendar_event'
  | 'find_contact'
  | 'send_message'
  | 'send_email'
  | 'call_phone';

const TOOL_ORDER: ToolName[] = [
  'send_message',
  'send_email',
  'call_phone',
  'add_calendar_event',
  'set_timer',
  'set_reminder',
  'copy_to_clipboard',
  'open_map',
  'open_link',
  'search_documents',
  'read_calendar',
  'find_contact',
  'web_search',
  'search_conversations',
  'convert_units',
  'get_device_status',
  'calculate',
  'get_current_datetime',
];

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
    'price',
    'wyszukaj',
    'znajdz',
    'najnowsz',
    'wiadomosc',
    'pogod',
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
    'o ktorej mam',
    'mam jutro',
    'mam dzis',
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
  add_calendar_event: [
    'add to my calendar',
    'add to calendar',
    'to my calendar',
    'to the calendar',
    'put in my calendar',
    'schedule a',
    'create an event',
    'new event',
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
    'nummer',
    'numero',
    'contacto',
    'नंबर',
    'संपर्क',
  ],
  send_message: [
    'text ',
    'sms',
    'message',
    'napisz do',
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
    'polacz',
    'wybierz numer',
    'anrufen',
    'llamar',
    'कॉल',
    'फ़ोन',
    'फोन',
  ],
  set_timer: [
    'timer',
    'countdown',
    'minutnik',
    'odlicz',
    'temporizador',
    'टाइमर',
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
    'erinner',
    'wecker',
    'recuerda',
    'recordatorio',
    'याद दिला',
    'रिमाइंडर',
    'अलार्म',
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

const GREETINGS = ['dzien dobry', 'guten tag', 'good day', 'शुभ दिन'];

const DATE_OR_CLOCK = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}:\d{2}\b/gu;
const MESSAGE_TO_SOMEONE = /(?<![\p{L}\p{M}\p{N}])napisz\s+\p{L}+\s*,?\s+ze\b/u;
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

export const asksAboutRatherThanRequests = (question: string): boolean => {
  const folded = foldForMatching(question);
  if (ASKS_FOR_DIRECTIONS.test(folded)) return false;
  return (
    OPENS_WITH_QUESTION_WORD.test(folded) || HAS_QUESTION_WORD.test(folded)
  );
};

export const cuedToolNames = (question: string): Set<string> => {
  const folded = foldForMatching(question).replace(GREETING, ' ');
  const cued = new Set<string>(
    TOOL_ORDER.filter((name) => CUE_PATTERNS[name].test(folded))
  );
  if (ARITHMETIC.test(folded.replace(DATE_OR_CLOCK, ' '))) {
    cued.add('calculate');
  }
  if (MESSAGE_TO_SOMEONE.test(folded)) cued.add('send_message');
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
  if (STATE_GATED.has(name as ToolName) && !stateOffers(name, state)) return 0;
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
  const isQuestion = asksAboutRatherThanRequests(question);
  return available
    .map((tool) => ({ tool, score: scoreOf(tool, cued, state, isQuestion) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || orderOf(a.tool) - orderOf(b.tool))
    .slice(0, MAX_TOOLS_PER_TURN)
    .map(({ tool }) => tool);
};
