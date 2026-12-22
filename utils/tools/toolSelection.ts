import { MAX_TOOLS_PER_TURN } from '../../constants/tool-calling';
import { foldForMatching } from '../queryTerms';
import type { ChatTool } from './chatTools';
import { asksForTimeElsewhere } from './timeZones';

export interface ToolTurnState {
  hasDocuments: boolean;
  webEnabled: boolean;
  continuesTimeQuestion?: boolean;
  computes?: boolean;
}

type ToolName =
  | 'get_current_datetime'
  | 'convert_time'
  | 'calculate'
  | 'get_device_status'
  | 'web_search'
  | 'open_page'
  | 'find_in_page'
  | 'click_on_page'
  | 'search_documents'
  | 'search_conversations'
  | 'convert_units'
  | 'set_timer'
  | 'set_reminder'
  | 'copy_to_clipboard'
  | 'open_link'
  | 'open_map';

const TOOL_ORDER: ToolName[] = [
  'set_timer',
  'set_reminder',
  'copy_to_clipboard',
  'open_map',
  'open_link',
  'search_documents',
  'web_search',
  'open_page',
  'find_in_page',
  'click_on_page',
  'search_conversations',
  'convert_units',
  'convert_time',
  'get_device_status',
  'calculate',
  'get_current_datetime',
];

const DEFAULT_TOOLS: ReadonlySet<ToolName> = new Set([
  'calculate',
  'get_current_datetime',
]);

const WEB_TOOLS: ReadonlySet<string> = new Set([
  'web_search',
  'open_page',
  'find_in_page',
  'click_on_page',
]);

const AGENT_CORE_TOOLS: ReadonlySet<string> = new Set([
  'web_search',
  'open_page',
]);

const STATE_GATED: ReadonlySet<ToolName> = new Set([
  'web_search',
  'open_page',
  'find_in_page',
  'click_on_page',
  'search_documents',
]);

const SCORE = { actionCue: 3, infoCue: 2, chatState: 2, fallback: 1 } as const;

const CUES: Record<ToolName, string[]> = {
  get_current_datetime: [
    'today',
    'date',
    'day',
    'time',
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
  convert_time: [],
  calculate: [
    'plus',
    'minus',
    'times',
    'divided',
    'multiply',
    'percent',
    'sum',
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
    'जोड़',
    'घटा',
    'प्रतिशत',
    'कितना होता',
    'हिसाब',
    'zaplac',
    'zaoszczedz',
    'przelicz',
    'roznic',
    'lacznie',
    'difference',
    'by how much',
    'roughly how much',
    'how much more',
    'how much less',
    'how many times',
    'o ile',
    'how old',
    'percentage',
    'फीसदी',
    'فیصد',
    'wie alt',
    'ile ma lat',
    'उम्र',
    'عمر',
    'pro monat',
    'per month',
    'miesiecznie',
    'in total',
    'spare ich',
    'insgesamt',
    'differenz',
    'umrechn',
    'अंतर',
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
  open_page: [
    'github',
    'website',
    'page',
    'strona',
    'stronie',
    'webseite',
    'वेबसाइट',
  ],
  find_in_page: [],
  click_on_page: [],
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

const ARITHMETIC = /\d\s*[-+*/x×÷^]\s*\d|\d\s*%|\d\s*procent/u;
const ESCAPE = /[.*+?^${}()|[\]\\]/g;

const MATCHES_NOTHING = /(?!)/u;

const cuePattern = (cues: string[]): RegExp =>
  cues.length === 0
    ? MATCHES_NOTHING
    : new RegExp(
        `(?<![\\p{L}\\p{M}\\p{N}])(?:${cues
          .map((cue) => foldForMatching(cue).replace(ESCAPE, '\\$&'))
          .join('|')})`,
        'u'
      );

const CUE_PATTERNS = Object.fromEntries(
  Object.entries(CUES).map(([name, cues]) => [name, cuePattern(cues)])
) as Record<ToolName, RegExp>;

export const cuedToolNames = (question: string): Set<string> => {
  const folded = foldForMatching(question);
  const cued = new Set<string>(
    TOOL_ORDER.filter((name) => CUE_PATTERNS[name].test(folded))
  );
  if (ARITHMETIC.test(folded)) cued.add('calculate');
  if (asksForTimeElsewhere(question)) cued.add('convert_time');
  return cued;
};

const ASKS_FOR_INFORMATION = cuePattern([
  'tell me',
  'what',
  'which',
  'who',
  'how many',
  'how much',
  'when',
  'read',
  'summar',
  'check',
  'find',
  'look up',
  'powiedz',
  'przeczytaj',
  'sprawdz',
  'znajdz',
  'jaki',
  'jaka',
  'jakie',
  'ile',
  'kto',
  'kiedy',
  'podsumuj',
  'was ',
  'welche',
  'wie viel',
  'lies',
  'que',
  'cual',
  'cuanto',
  'बताओ',
  'बताइए',
  'क्या',
  'कितन',
  'पढ़',
]);

const ASKS_FOR_A_SPECIFICATION = cuePattern([
  'capacity',
  'mah',
  'pojemnosc',
  'kapazitat',
  'akkukapazitat',
  'क्षमता',
  'گنجائش',
]);

const readsRatherThanOpens = (folded: string, state: ToolTurnState) =>
  state.webEnabled &&
  (folded.includes('?') || ASKS_FOR_INFORMATION.test(folded));

const stateOffers = (name: string, state: ToolTurnState): boolean =>
  (name === 'search_documents' && state.hasDocuments) ||
  (WEB_TOOLS.has(name) && state.webEnabled);

const scoreOf = (
  tool: ChatTool,
  cued: Set<string>,
  state: ToolTurnState
): number => {
  const name = tool.schema.name;
  if (STATE_GATED.has(name as ToolName) && !stateOffers(name, state)) return 0;
  if (cued.has(name)) {
    return tool.kind === 'action' ? SCORE.actionCue : SCORE.infoCue;
  }
  if (tool.kind === 'action') return 0;
  if (stateOffers(name, state)) return SCORE.chatState;
  return DEFAULT_TOOLS.has(name as ToolName) ? SCORE.fallback : 0;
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
  if (readsRatherThanOpens(foldForMatching(question), state)) {
    cued.delete('open_link');
  }
  if (state.webEnabled) cued.delete('get_current_datetime');
  if (ASKS_FOR_A_SPECIFICATION.test(foldForMatching(question))) {
    cued.delete('get_device_status');
  }
  if (state.continuesTimeQuestion) cued.add('convert_time');
  if (state.computes) cued.add('calculate');
  const isPreferred = (name: string) =>
    cued.has(name) || (state.webEnabled && AGENT_CORE_TOOLS.has(name));
  return available
    .map((tool) => ({
      tool,
      score: scoreOf(tool, cued, state),
      askedFor: isPreferred(tool.schema.name) ? 1 : 0,
    }))
    .filter(({ score }) => score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.askedFor - a.askedFor ||
        orderOf(a.tool) - orderOf(b.tool)
    )
    .slice(0, MAX_TOOLS_PER_TURN)
    .map(({ tool }) => tool);
};
