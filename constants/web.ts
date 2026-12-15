export const WEB_SEARCH_MAX_RESULTS = 5;

export const WEB_VERBATIM_MIN_RESULTS = 3;

export const WEB_MIN_SAME_SCRIPT_RESULTS = 1;
export const WEB_SEARCH_TIMEOUT_MS = 8000;
export const WEB_SEARCH_OVERALL_TIMEOUT_MS = 90000;
export const WEB_SLOW_DEVICE_NOTE_MS = 8000;
export const WEB_SNIPPET_MAX_CHARS = 500;
export const WEB_FETCH_TOP_N_CONTENT = 2;
export const WEB_CONTENT_MAX_CHARS = 1500;
export const WEB_CONTENT_MIN_CHARS = 120;

export const WEB_ADAPTIVE_ENRICH = true;
export const WEB_ENRICH_WAVE_FIRST = 2;
export const WEB_ENRICH_WAVE_STEP = 2;
export const WEB_CONTENT_FETCH_TIMEOUT_MS = 8000;

export const WEB_OFFLOAD_LLM_FOR_EMBEDDINGS = false;
export const WEB_BENCH_LOGS = false;

export const LOW_MEMORY_DEVICE_GB = 6.5;
export const LOW_MEMORY_DEVICE_IOS_GB = 4;
export const STRONG_DEVICE_MEMORY_GB = 8;

export const WEB_RETRIEVAL_FETCH_TOP_N = 5;
export const WEB_RETRIEVAL_CHUNK_CHARS = 500;
export const WEB_RETRIEVAL_CHUNK_OVERLAP = 80;
export const WEB_RETRIEVAL_MAX_CHUNKS = 40;
export const WEB_RETRIEVAL_TOP_K = 6;
export const WEB_RETRIEVAL_MIN_TOP_K = 2;
export const WEB_RETRIEVAL_MAX_PER_PAGE = 3;

export const WEB_FAVICON_URL = (host: string): string =>
  `https://icons.duckduckgo.com/ip3/${host}.ico`;

export const WEB_EVAL_CONFIDENCE_HIGH = 0.6;
export const WEB_EVAL_CONFIDENCE_LOW = 0.35;
export const WEB_AGREEMENT_ENABLED = true;
export const WEB_AGREEMENT_MIN_HOSTS = 2;
export const WEB_AGREEMENT_SINGLE_HOST_FACTOR = 0.85;
export const WEB_AGREEMENT_MAX_CLAIMS = 12;
export const WEB_AGREEMENT_MAX_TEXT_CHARS = 4000;
export const WEB_AGREEMENT_MIN_BARE_VALUE = 10;

export const WEB_RECOVERY_ENABLED = true;
export const WEB_RECOVERY_MAX_QUERIES = 1;
export const WEB_RECOVERY_MAX_RESULTS = 3;
export const WEB_RECOVERY_SUBJECT_MAX_TERMS = 4;
export const WEB_RECOVERY_MAX_EXCLUSIONS = 2;
export const WEB_RECOVERY_HOST_FAILURE_LIMIT = 2;

export const WEB_QUERY_REWRITE = true;
export const WEB_QUERY_CONTEXT_TURNS = 3;
export const WEB_QUERY_CONTEXT_TURN_MAX_CHARS = 160;
export const WEB_QUERY_MAX_CHARS = 160;
export const WEB_QUERY_GATE = true;
export const WEB_QUERY_MAX_SUBQUERIES = 3;
export const WEB_QUERY_CONCISE_MAX_WORDS = 6;
export const WEB_QUERY_INTENT_MAX_CHARS = 80;

export const WEB_FAST_PLAN_MIN_TERMS = 2;

export const WEB_ANSWER_SHAPE_MAX_PAGES = 4;
export const WEB_REFINED_QUERY_MAX_TERMS = 8;
export const WEB_SEARCH_DEEP_RESULTS = 10;
export const WEB_DEEP_EXTRA_PAGES = 3;
export const WEB_MODEL_SUFFICIENCY_CHECK = true;
export const WEB_SUFFICIENCY_NOTES_CHARS = 1800;
export const WEB_SUFFICIENCY_MAX_CHECKS = 3;
export const WEB_DEEP_MAX_STEPS = 2;

export const WEB_FOLLOW_LINKS = true;
export const WEB_FOLLOW_MAX_LINKS = 3;
export const WEB_PDF_MAX_BYTES = 6_000_000;

export const URL_FETCH_TIMEOUT_MS = 12000;
export const URL_FETCH_MAX_BYTES = 2_000_000;
export const URL_PARSE_MAX_CHARS = 600_000;
export const WEB_PAGE_LINKS_MAX = 200;
export const WEB_PRODUCT_LIST_MAX_ITEMS = 10;
export const WEB_PRODUCT_VARIANTS_MAX = 30;
export const WEB_PRODUCT_LINE_MAX_CHARS = 1200;
export const WEB_PRODUCT_ITEM_NAME_MAX_CHARS = 80;
export const WEB_PRODUCT_ITEM_URL_MAX_CHARS = 100;
export const WEB_PAGE_LINK_TEXT_MAX_CHARS = 80;
export const URL_FETCH_USER_AGENT =
  'Mozilla/5.0 (compatible; PrivateMind/1.0; +on-device)';

export const URL_FETCH_ACCEPTED_CONTENT_TYPE = /text\/|\+xml|\/xml|\/json/i;

export const BINARY_BODY_SIGNATURES = [
  '%PDF-',
  'PK\x03\x04',
  '\x89PNG',
  '\xff\xd8\xff',
  'GIF8',
];

export const WEB_CACHE_TTL_MS = 10 * 60 * 1000;
export const WEB_SERP_CACHE_MAX_ENTRIES = 32;
export const WEB_PAGE_CACHE_MAX_CHARS = 250_000;
export const WEB_PAGE_CACHE_MIN_COST = 1_000;

export const WEB_TRACE_TO_FILE = false;
export const WEB_TRACE_KEEP_FILES = 60;

export const WEB_SEARCH_ENABLED = true;

export const RAG_PRIORITY_OVER_WEB_SEARCH = true;

export interface ScrapeEngine {
  id: string;
  url: string;
  regionParam?: string;
}

export const SCRAPE_ENGINES: ScrapeEngine[] = [
  {
    id: 'ddg-html',
    url: 'https://html.duckduckgo.com/html/?q=',
    regionParam: 'kl',
  },
  {
    id: 'ddg-lite',
    url: 'https://lite.duckduckgo.com/lite/?q=',
    regionParam: 'kl',
  },
  { id: 'brave', url: 'https://search.brave.com/search?q=' },
  { id: 'mojeek', url: 'https://www.mojeek.com/search?q=' },
];

export const SEARCH_REGION_BY_LANGUAGE: Record<string, string> = {
  pl: 'pl-pl',
  de: 'de-de',
  fr: 'fr-fr',
  es: 'es-es',
  pt: 'br-pt',
  it: 'it-it',
  nl: 'nl-nl',
  ru: 'ru-ru',
  uk: 'ua-uk',
  tr: 'tr-tr',
  id: 'id-id',
  hi: 'in-en',
  ur: 'pk-en',
  ar: 'xa-ar',
  zh: 'cn-zh',
  ja: 'jp-jp',
  ko: 'kr-kr',
  cs: 'cz-cs',
  sv: 'se-sv',
};
export const SCRAPE_MIN_DELAY_MS = 1500;
export const SCRAPE_PAGE_LOAD_TIMEOUT_MS = 20000;
export const SCRAPE_CHALLENGE_TIMEOUT_MS = 120000;
export const SCRAPE_CHALLENGE_COOLDOWN_MS = 10 * 60 * 1000;
export const SCRAPE_REINJECT_DELAY_MIN_MS = 1000;
export const SCRAPE_REINJECT_DELAY_MAX_MS = 2200;

export const SCRAPE_HOST_OFFSCREEN_TOP = -10000;
export const SCRAPE_HOST_OFFSCREEN_HEIGHT = 600;
