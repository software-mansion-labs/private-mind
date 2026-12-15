import type { WebSearchResult } from '../types';
import type { FetchText } from './githubPages';
import { goalTermsOf } from './linkRanking';
import { foldForMatching } from '../../queryTerms';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const WIKIPEDIA_SEARCH = 'https://en.wikipedia.org/w/api.php';
const WIKIDATA = 'https://www.wikidata.org/w/api.php';
const JSON_ACCEPT = 'application/json';
const PLACES_MAX = 1;
const NOMINATIM_MIN_GAP_MS = 1100;

const PLACE_INTENT =
  /(?<![\p{L}\p{N}])(?:open\p{L}*|hours?|closed|when|address|where|ticket\p{L}*|admission|museum|restaurant|bar|cafe|café|godzin\p{L}*|otwar\p{L}*|czynn\p{L}*|bilet\p{L}*|muzeum|muzeach|restauracj\p{L}*|adres\p{L}*|gdzie|öffnungszeit\p{L}*|geöffnet|eintritt\p{L}*|museum\p{L}*|खुल\p{L}*|समय|संग्रहालय)(?![\p{L}\p{N}])/iu;
const OFFICIAL_INTENT =
  /(?<![\p{L}\p{N}])(?:official|website|ticket\p{L}*|admission|menu\p{L}*|museum\p{L}*|restaurant\p{L}*|strona|stron\p{L}*|bilet\p{L}*|wstęp\p{L}*|menu|karta|karcie|muzeum|restauracj\p{L}*|speisekarte|eintritt\p{L}*|मेन्यू|टिकट)(?![\p{L}\p{N}])/iu;
const QUESTION_WORDS =
  /(?<![\p{L}\p{N}])(?:what|when|where|which|how|much|many|is|are|the|a|an|of|in|at|on|to|for|does|do|o|której|którym|jakie|jaka|jaki|ile|kosztuje|kosztują|czy|jest|są|w|we|na|do|z|wann|hat|das|die|der|was|wie|viel|kostet|open\p{L}*|hours?|price\p{L}*|cost\p{L}*|ticket\p{L}*|menu\p{L}*|godzin\p{L}*|otwier\p{L}*|otwar\p{L}*|bilet\p{L}*|cen\p{L}*|geöffnet|öffnungszeit\p{L}*|speisekarte|preis\p{L}*)(?![\p{L}\p{N}])/giu;

type Json = Record<string, unknown>;

const str = (value: unknown): string =>
  typeof value === 'string' ? value : value == null ? '' : String(value);

let lastNominatimAt = 0;

const politely = async (): Promise<void> => {
  const wait = lastNominatimAt + NOMINATIM_MIN_GAP_MS - Date.now();
  lastNominatimAt = Math.max(
    Date.now(),
    lastNominatimAt + NOMINATIM_MIN_GAP_MS
  );
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
};

export const placeNameOf = (question: string): string =>
  question
    .replace(/[?!.,;:"„”'’]/g, ' ')
    .replace(QUESTION_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const describePlace = (place: Json): WebSearchResult | null => {
  const tags = (place.extratags as Json | undefined) ?? {};
  const hours = str(tags.opening_hours);
  const website = str(tags.website) || str(tags['contact:website']);
  if (!hours && !website) return null;
  const facts = [
    hours ? `Opening hours (OpenStreetMap): ${hours}` : '',
    tags.check_date ? `checked ${str(tags.check_date)}` : '',
    website ? `official website: ${website}` : '',
    `address: ${str(place.display_name)}`,
  ].filter(Boolean);
  return {
    title: `${str(place.name) || str(place.display_name).split(',')[0]} — OpenStreetMap`,
    url:
      website ||
      `https://www.openstreetmap.org/${str(place.osm_type)}/${str(place.osm_id)}`,
    snippet: facts.join('; '),
    content: facts.join('\n'),
  };
};

const namesThePlace = (place: Json, terms: string[]): boolean => {
  const name = foldForMatching(str(place.name) || str(place.display_name));
  const shared = terms.filter((term) => name.includes(term)).length;
  return shared >= Math.min(2, terms.length);
};

export const placeResults = async (
  question: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<WebSearchResult[]> => {
  if (!PLACE_INTENT.test(question)) return [];
  const name = placeNameOf(question);
  if (name.length < 3) return [];
  await politely();
  const places = JSON.parse(
    await fetchText(
      `${NOMINATIM}?q=${encodeURIComponent(name)}&format=jsonv2&extratags=1&limit=${PLACES_MAX}`,
      JSON_ACCEPT,
      signal
    )
  ) as Json[];
  const terms = goalTermsOf(name);
  return places
    .filter((place) => namesThePlace(place, terms))
    .map(describePlace)
    .filter((place): place is WebSearchResult => place !== null)
    .slice(0, PLACES_MAX);
};

const NOT_A_PLACE =
  /\((?:[^)]*\b)?(?:film|tv|series|serial|album|song|novel|book|band|game|episode|program\p{L}*)\b/iu;

const titleNamesIt = (title: string, name: string): boolean => {
  if (!title || NOT_A_PLACE.test(title)) return false;
  const named = foldForMatching(name);
  const titleTerms = goalTermsOf(title.replace(/\(.*?\)/g, ' '));
  return (
    titleTerms.length > 0 && titleTerms.every((term) => named.includes(term))
  );
};

export const officialSiteResults = async (
  question: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<WebSearchResult[]> => {
  if (!OFFICIAL_INTENT.test(question)) return [];
  const name = placeNameOf(question);
  if (name.length < 3) return [];
  const found = JSON.parse(
    await fetchText(
      `${WIKIPEDIA_SEARCH}?action=query&generator=search&gsrsearch=${encodeURIComponent(name)}&gsrlimit=1&prop=pageprops&ppprop=wikibase_item&format=json&origin=*`,
      JSON_ACCEPT,
      signal
    )
  ) as { query?: { pages?: Record<string, Json> } };
  const article = Object.values(found.query?.pages ?? {})[0];
  if (!titleNamesIt(str(article?.title), name)) return [];
  const item = str((article?.pageprops as Json | undefined)?.wikibase_item);
  if (!item) return [];
  const claims = JSON.parse(
    await fetchText(
      `${WIKIDATA}?action=wbgetclaims&entity=${item}&property=P856&format=json&origin=*`,
      JSON_ACCEPT,
      signal
    )
  ) as { claims?: { P856?: Json[] } };
  const site = str(
    (
      (claims.claims?.P856?.[0]?.mainsnak as Json | undefined)?.datavalue as
        Json | undefined
    )?.value
  );
  if (!/^https?:\/\//i.test(site)) return [];
  return [
    {
      title: `${str(article!.title)} — official website (from Wikidata)`,
      url: site,
      snippet: `The official site of ${str(article!.title)}. Open it for current prices, hours and menus.`,
    },
  ];
};

export const placeAndSiteResults = async (
  query: string,
  fetchText: FetchText,
  signal?: AbortSignal
): Promise<WebSearchResult[]> => {
  const [official, places] = await Promise.all([
    officialSiteResults(query, fetchText, signal).catch(() => []),
    placeResults(query, fetchText, signal).catch(() => []),
  ]);
  const seen = new Set<string>();
  return [...places, ...official].filter((result) => {
    const key = result.url.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
