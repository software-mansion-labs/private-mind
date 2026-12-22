import type { ChatTool } from '../../tools/chatTools';
import type { LLMToolCall } from '../../../types/llmMessage';
import { isSmallTalk } from '../buildSearchQuery';
import { SIGN_IN_NEEDED_PREFIX } from '../../tools/runToolLoop';
import { stringArgument } from '../../tools/toolArguments';
import { needsTimeConversion, placesNamedIn } from '../../tools/timeZones';
import { hostname } from '../hostname';
import type { WebSearchResult } from '../types';
import type { AgentPage, NumberedChoice, PageLoader } from './agentPage';
import { goalTermsOf } from './linkRanking';
import { asksAboutSomethingNearby } from './nearbyQuestion';
import { isBotWall } from './botWall';
import {
  asksForCurrentState,
  freshestFirst,
  outdatedPageNote,
  withoutPastYears,
} from './freshness';
import {
  linkIntentsOf,
  linksWorthOpening,
  pageIsAlreadyOnIntent,
} from '../followLinks';
import {
  describePage,
  findInPage,
  type ObservationBudget,
} from './pageObservation';

export interface BrowsingDeps {
  goal: string;
  search: (query: string, signal?: AbortSignal) => Promise<WebSearchResult[]>;
  searchWasBlocked?: () => boolean;
  siteSearch?: (
    query: string,
    signal?: AbortSignal
  ) => Promise<WebSearchResult[]>;
  readSearch?: (
    query: string,
    signal?: AbortSignal
  ) => Promise<WebSearchResult[]>;
  factSearch?: (
    query: string,
    signal?: AbortSignal
  ) => Promise<WebSearchResult[]>;
  loader: PageLoader;
  now?: () => Date;
  limits?: BrowsingLimits;
  onPageRead?: (page: AgentPage) => void;
  askToSignIn?: (url: string, signal?: AbortSignal) => Promise<boolean>;
  press?: (
    pageUrl: string,
    button: number,
    signal?: AbortSignal
  ) => Promise<AgentPage | null>;
}

export interface BrowsingLimits {
  budget: ObservationBudget;
  searchResults: number;
  snippetChars: number;
  excerptChars: number;
  searchResultChars: number;
  pageResultChars: number;
  followedExcerptChars: number;
}

export const DEFAULT_OBSERVATION_BUDGET: ObservationBudget = {
  contentChars: 2200,
  links: 10,
};

export const FULL_BROWSING_LIMITS: BrowsingLimits = {
  budget: DEFAULT_OBSERVATION_BUDGET,
  searchResults: 6,
  snippetChars: 200,
  excerptChars: 900,
  searchResultChars: 4500,
  pageResultChars: 5600,
  followedExcerptChars: 1500,
};

export const COMPACT_BROWSING_LIMITS: BrowsingLimits = {
  budget: { contentChars: 1100, links: 5 },
  searchResults: 4,
  snippetChars: 160,
  excerptChars: 400,
  searchResultChars: 1500,
  pageResultChars: 1700,
  followedExcerptChars: 500,
};

const FIND_PHRASE_MAX_CHARS = 80;
const FIND_PHRASE_KEPT_WORDS = 4;
const BARE_DOMAIN = /^[\w-]+(?:\.[\w-]+)+(?:[/?#].*)?$/;
const CHOICE_NUMBER = /^\W*(\d{1,3})\W*$/;

interface BrowsingSession {
  choices: NumberedChoice[];
  current: AgentPage | null;
  pages: Map<string, AgentPage>;
  failed: Map<string, string>;
  searches: Map<string, WebSearchResult[]>;
  lastQuery: string;
}

const clip = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

const describeResult = (
  result: WebSearchResult,
  index: number,
  limits: BrowsingLimits
): string => {
  const head = `[${index + 1}] ${result.title} — ${result.url}`;
  const excerpt = result.content
    ?.split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n      ');
  return excerpt
    ? `${head}\n    From the page: ${clip(excerpt, limits.excerptChars)}`
    : `${head}\n    ${clip(result.snippet.replace(/\s+/g, ' ').trim(), limits.snippetChars)}`;
};

const describeResults = (
  query: string,
  results: WebSearchResult[],
  limits: BrowsingLimits
): string =>
  results.length === 0
    ? `No results for "${query}". Try a shorter query: the name and one key word, without quotes.`
    : [
        `Results for "${query}" (call open_page with a number to read more of one):`,
        ...results.map((result, index) =>
          describeResult(result, index, limits)
        ),
      ].join('\n');

const targetUrl = (
  target: string,
  session: BrowsingSession
): string | { error: string } => {
  const numbered = target.match(CHOICE_NUMBER);
  if (numbered) {
    const choice = session.choices[Number(numbered[1]) - 1];
    return choice
      ? choice.url
      : {
          error: session.choices.length
            ? `Error: there is no [${numbered[1]}] in the last list. Use a number from 1 to ${session.choices.length} or a full URL.`
            : `Error: there is no list yet. Call web_search first, or open_page with a full URL.`,
        };
  }
  const trimmed = target.trim().replace(/^<|>$/g, '');
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (BARE_DOMAIN.test(trimmed)) return `https://${trimmed}`;
  return {
    error: `Error: "${target}" is not a link number or a URL. Use a number from the last list or a full URL.`,
  };
};

export const SEARCH_BLOCKED =
  'Error: the search engine is blocking searches right now (it asked to prove a human is searching), so nothing was searched. Do not answer from memory, and do not guess names, numbers or dates. Tell the user, in the language of the question, that the web search is unavailable at the moment and to try again in a few minutes.';

const SAME_SEARCH_NOTE =
  'This search asks for the same words as an earlier one, so here are its results again. Open one of them instead of searching again.';

const searchKey = (query: string): string =>
  goalTermsOf(query).sort().join(' ') || query.trim().toLowerCase();

const BLOCKED_STATUS = /HTTP (40[13]|429|451)|blocked|captcha|challenge/i;

export const signInNeeded = (url: string): string =>
  `${SIGN_IN_NEEDED_PREFIX} ${url}\n${hostname(url)} shows a sign-in page instead of the content. Do not open it again. If no other page answers the question, reply by asking the user to sign in to ${hostname(url)} in Private Mind (Settings > Websites and sign-ins) and to ask again.`;

const unreadablePage = (url: string, error: unknown): string => {
  const reason = String((error as Error)?.message ?? error);
  const why = BLOCKED_STATUS.test(reason)
    ? 'the site refuses automated reading'
    : 'it could not be loaded';
  return `Error: ${hostname(url)} cannot be read (${why}). Do not open it again; open a different result or link instead.`;
};

const readableAddress = (url: string): string =>
  `${hostname(url)}${url.replace(/^https?:\/\/[^/]+/i, '')}`;

const pagePreview = (
  args: Record<string, unknown>,
  session: BrowsingSession
): string | undefined => {
  const target = stringArgument(args, 'target');
  if (!target) return undefined;
  if (/^https?:\/\//i.test(target)) return readableAddress(target);
  const chosen = targetUrl(target, session);
  return typeof chosen === 'string' ? readableAddress(chosen) : target;
};

const clippedToFit = (text: string, limit: number): string =>
  text.length > limit ? `${text.slice(0, Math.max(0, limit - 1))}…` : text;

export const createBrowsingTools = ({
  goal,
  search,
  searchWasBlocked,
  siteSearch,
  readSearch,
  factSearch,
  loader,
  now = () => new Date(),
  limits = FULL_BROWSING_LIMITS,
  onPageRead,
  askToSignIn,
  press,
}: BrowsingDeps): ChatTool[] => {
  const { budget } = limits;
  const askedToSignIn = new Set<string>();
  const session: BrowsingSession = {
    choices: [],
    current: null,
    pages: new Map(),
    failed: new Map(),
    searches: new Map(),
    lastQuery: '',
  };
  const focus = () => [goal, session.lastQuery].filter(Boolean).join(' ');
  const wantsCurrentState = asksForCurrentState(goal);
  const currentYear = () => now().getFullYear();

  const intents = linkIntentsOf(goal);

  const followIntentLink = async (
    page: AgentPage,
    signal?: AbortSignal
  ): Promise<string | null> => {
    if (intents.length === 0 || pageIsAlreadyOnIntent(page, intents)) {
      return null;
    }
    const [link] = linksWorthOpening({
      question: goal,
      queries: [session.lastQuery].filter(Boolean),
      pages: [
        {
          title: page.title,
          url: page.url,
          snippet: '',
          links: page.links.filter(
            (candidate) =>
              hostname(candidate.url) === hostname(page.url) &&
              pageIsAlreadyOnIntent(
                { title: candidate.text, url: candidate.url },
                intents
              )
          ),
        },
      ],
      intents,
      skip: new Set([...session.pages.keys(), ...session.failed.keys()]),
      max: 1,
    });
    if (!link) return null;
    const linked = await loader.load(link.url, signal).catch(() => null);
    if (!linked) return null;
    session.pages.set(link.url, linked);
    onPageRead?.(linked);
    const excerpt = describePage(linked, focus(), {
      contentChars: limits.followedExcerptChars,
      links: 0,
    });
    return `This page links to "${link.text}", which was opened too:\n${excerpt.text}`;
  };

  const webSearch: ChatTool = {
    label: 'Searched the web',
    kind: 'info',
    maxResultChars: limits.searchResultChars,
    schema: {
      name: 'web_search',
      description:
        'Search the web. Returns a numbered list of results with short snippets; open one with open_page.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'search query' } },
        required: ['query'],
      },
    },
    execute: async (args, signal) => {
      const asked = stringArgument(args, 'query');
      if (!asked) return 'Error: web_search needs a "query" argument.';
      const written =
        session.searches.size === 0
          ? firstQueryInQuestionScript(goal, asked)
          : asked;
      const query = wantsCurrentState
        ? withoutPastYears(written, goal, currentYear())
        : written;
      session.lastQuery = query;
      const key = searchKey(query);
      const earlier = session.searches.get(key);
      if (earlier) {
        session.choices = earlier.map((result) => ({
          url: result.url,
          text: result.title,
        }));
        return `${SAME_SEARCH_NOTE}\n${describeResults(query, earlier, limits)}`;
      }
      const site = siteSearch
        ? await siteSearch(query, signal).catch(() => [])
        : [];
      const searchWeb = async (): Promise<WebSearchResult[]> => {
        const read = readSearch
          ? await readSearch(query, signal).catch(() => [])
          : [];
        return read.length > 0 ? read : search(query, signal);
      };
      const [web, facts] = await Promise.all([
        site.length > 0
          ? []
          : searchWeb().catch((error: unknown) =>
              factSearch ? [] : Promise.reject(error)
            ),
        site.length === 0 && factSearch
          ? factSearch(query, signal).catch(() => [])
          : [],
      ]);
      const leading = [...site, ...facts];
      const seen = new Set(leading.map((result) => result.url));
      const results = [
        ...leading,
        ...(wantsCurrentState ? freshestFirst(web, currentYear()) : web).filter(
          (result) => !seen.has(result.url)
        ),
      ].slice(0, limits.searchResults + leading.length);
      if (results.length === 0 && searchWasBlocked?.()) return SEARCH_BLOCKED;
      session.searches.set(key, results);
      session.choices = results.map((result) => ({
        url: result.url,
        text: result.title,
      }));
      return describeResults(query, results, limits);
    },
  };

  const openPage: ChatTool = {
    label: 'Opened a page',
    kind: 'info',
    repeatable: true,
    maxResultChars: limits.pageResultChars,
    preview: (args) => pagePreview(args, session),
    schema: {
      name: 'open_page',
      description:
        'Open and read a web page. target is a number from the last list of results or links, or a full URL such as https://github.com/owner/repo. Returns the relevant text and numbered links you can open next.',
      parameters: {
        type: 'object',
        properties: {
          target: {
            type: 'string',
            description: 'a number from the last list, or a URL',
          },
        },
        required: ['target'],
      },
    },
    execute: async (args, signal) => {
      const target =
        stringArgument(args, 'target') ?? stringArgument(args, 'url');
      if (!target) return 'Error: open_page needs a "target" argument.';
      const url = targetUrl(target, session);
      if (typeof url !== 'string') return url.error;
      const earlierFailure = session.failed.get(url);
      if (earlierFailure) return earlierFailure;
      let page = session.pages.get(url);
      if (!page) {
        try {
          page = await loader.load(url, signal);
          if (page.needsSignIn && askToSignIn && !askedToSignIn.has(url)) {
            askedToSignIn.add(url);
            if (await askToSignIn(url, signal)) {
              page = await loader.load(url, signal);
            }
          }
        } catch (error) {
          const refusal = unreadablePage(url, error);
          session.failed.set(url, refusal);
          return refusal;
        }
      }
      if (page.needsSignIn) {
        const refusal = signInNeeded(url);
        session.failed.set(url, refusal);
        return refusal;
      }
      if (isBotWall(page)) {
        const refusal = unreadablePage(url, new Error('challenge'));
        session.failed.set(url, refusal);
        return refusal;
      }
      session.pages.set(url, page);
      session.current = page;
      onPageRead?.(page);
      const observation = describePage(page, focus(), budget);
      session.choices = observation.choices;
      const followed = await followIntentLink(page, signal);
      const outdated = wantsCurrentState
        ? outdatedPageNote(page.text, currentYear())
        : null;
      const read = [observation.text, followed]
        .filter((part): part is string => Boolean(part))
        .join('\n\n');
      return outdated
        ? `${clippedToFit(read, limits.pageResultChars - outdated.length - 2)}\n\n${outdated}`
        : read;
    },
  };

  const findOnPage: ChatTool = {
    label: 'Searched the page',
    kind: 'info',
    repeatable: true,
    maxResultChars: limits.pageResultChars,
    schema: {
      name: 'find_in_page',
      description:
        'Look for a word or phrase on the page opened last. Returns the passages around it and matching links.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'word or phrase' } },
        required: ['text'],
      },
    },
    execute: async (args) => {
      const phrase =
        stringArgument(args, 'text') ?? stringArgument(args, 'query');
      if (!phrase) return 'Error: find_in_page needs a "text" argument.';

      const sought =
        phrase.length > FIND_PHRASE_MAX_CHARS
          ? phrase.split(/\s+/).slice(0, FIND_PHRASE_KEPT_WORDS).join(' ')
          : phrase;
      if (!session.current)
        return 'Error: no page is open yet. Call open_page first.';
      const observation = findInPage(session.current, sought, budget.links);
      if (observation.choices.length > 0) session.choices = observation.choices;
      return observation.text;
    },
  };

  const clickOnPage: ChatTool = {
    label: 'Pressed a button',
    kind: 'info',
    repeatable: true,
    maxResultChars: limits.pageResultChars,
    preview: (args) => {
      const button = stringArgument(args, 'button');
      return button ? `button ${button}` : undefined;
    },
    schema: {
      name: 'click_on_page',
      description:
        'Press a button on the page opened last, such as "Show more", a tab or a cookie banner. button is a number from the "Buttons on this page" list. Returns the page as it looks afterwards.',
      parameters: {
        type: 'object',
        properties: {
          button: {
            type: 'string',
            description: 'a button number from the last page',
          },
        },
        required: ['button'],
      },
    },
    execute: async (args, signal) => {
      const raw =
        stringArgument(args, 'button') ?? stringArgument(args, 'target');
      const number = raw?.match(CHOICE_NUMBER)?.[1];
      if (!number) return 'Error: click_on_page needs a button number.';
      const page = session.current;
      const control = page?.controls?.find(
        (candidate) => candidate.index === Number(number)
      );
      if (!page || !control || !press) {
        return 'Error: there is no such button on the page opened last. Use a number from its "Buttons on this page" list, or open_page instead.';
      }
      const after = await press(page.url, control.index, signal).catch(
        () => null
      );
      if (!after) {
        return `Error: pressing "${control.label}" did not work. Answer from what you have read, or open a different page.`;
      }
      session.current = after;
      session.pages.set(after.url, after);
      onPageRead?.(after);
      const observation = describePage(after, focus(), budget);
      session.choices = observation.choices;
      return `Pressed "${control.label}". The page now shows:\n${observation.text}`;
    },
  };

  return press
    ? [webSearch, openPage, findOnPage, clickOnPage]
    : [webSearch, openPage, findOnPage];
};

export const OPEN_A_PAGE_FIRST =
  'Before answering, open the most relevant result with open_page and check the answer on that page. Search results are short excerpts and can belong to another item or date.';

export const SEARCH_BEFORE_ANSWERING =
  "Before answering, call web_search with the user's own words and check the answer on a page. Facts you remember can be outdated or wrong.";

export const SEARCH_NOW =
  "You still have not searched, and an answer from memory can be wrong. Reply with only a web_search tool call for the user's question.";

const INFORMATION_REQUEST = /[?？؟]|(?:\S+\s+){2,}\S/u;

const NON_LATIN_LETTER =
  /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;

export const firstQueryInQuestionScript = (
  question: string,
  query: string
): string =>
  NON_LATIN_LETTER.test(question) && !NON_LATIN_LETTER.test(query)
    ? question.trim()
    : query;

export const asksForInformation = (question: string): boolean =>
  INFORMATION_REQUEST.test(question.trim());

export const answeredWithoutReading = (
  uses: { name: string; status: string }[]
): string | null =>
  uses.some((use) => use.name === 'web_search') &&
  !uses.some((use) => use.name === 'open_page' && use.status === 'ok')
    ? OPEN_A_PAGE_FIRST
    : null;

export const COMPUTE_BEFORE_ANSWERING =
  'The question asks for a figure you have to work out: a total, a difference, a saving or a conversion. Before answering, call calculate (or convert_units) with the numbers from the results or the conversation above, for example 3*95 or (66.80-63)*12, and give its result. Take both numbers in the same unit, for example metres and metres, not metres and feet. If a number you need, such as an exchange rate, is not above yet, search for it first.';

export const COMPUTE_NOW =
  'You have now read the numbers this needs. Do not answer that the page gives no ready figure: call calculate with the numbers above, for example 1199*0.9345, and answer with its result.';

const ASKS_TO_COMPUTE =
  /ile (?:za)?p[łl]ac|ile zaoszcz[eę]dz|ile wyjdzie|przelicz|policz|oblicz|o ile (?:wi[eę]cej|mniej|dro[żz]|ta[ńn]|punkt|procent|wzr|spad|si[eę] zmieni)|r[óo][żz]nic|[łl][aą]cznie|how much (?:will|would|do|did) i (?:pay|save|spend)|how much (?:more|less|cheaper)|by (?:roughly |about |approximately )?how much|how many times|difference|\bconvert|\bcalculate|in total|altogether|wie viel (?:spare|zahle|kostet)|umrechn|berechn|differenz|insgesamt|um wie viel|कितना (?:बच|देना)|अंतर|कुल कितना|गणना|کتنا بچ|فرق|کل کتنا/iu;

const COMPUTING_TOOLS: ReadonlySet<string> = new Set([
  'calculate',
  'convert_units',
]);

const ASKS_FOR_PERCENTAGE =
  /(?:what|which|how many) (?:percent|percentage)|by what (?:percent|percentage)|wie viel prozent|wieviel prozent|ile procent|o ile procent|कितने प्रतिशत|कितना प्रतिशत|کتنے فیصد|کتنا فیصد/iu;

const ASKS_FOR_CONVERSION =
  /\bin (?:euros?|dollars?|us dollars|pounds|z[łl]ot\p{L}*|rupees|yen)\b|\bna (?:z[łl]ot\p{L}*|euro|dolar\p{L}*)|\bin euro\b|in (?:z[łl]oty|pln|eur|usd|inr|pkr)\b|रुपये में|روپے میں|ڈالر میں/iu;

const ASKS_FOR_CLOCK_TIME =
  /\d{1,2}[:.]\d{2}.*(?:what (?:local )?time|która (?:będzie )?godzin|o której|wie spät|um wie viel uhr|कितने बजे|کتنے بجے)|(?:what (?:local )?time|która (?:będzie )?godzin|o której|wie spät|um wie viel uhr|कितने बजे|کتنے بجے).*\d{1,2}[:.]\d{2}/iu;

export const CONVERT_TIME_BEFORE_ANSWERING =
  'The question is about the clock time in another place. Do not work out time zones yourself: call convert_time with the city to answer for, the city the time is given in, the time, and for a flight its length as duration, for example to Tokyo, from Warsaw, time 15:00. Then answer with its result.';

const ASKS_WHEN_IT_PAYS_OFF =
  /lohnt (?:sie |es )?sich|break[- ]even|pays? (?:for )?itself|worth it|op[łl]aca si[eę]|zwraca si[eę]/iu;

const ASKS_FOR_INTEREST_OR_EARNINGS =
  /how much (?:interest|money|tax)\b|\bwould\b[^?.]{0,40}\b(?:earn|yield|make|cost me)\b|ile (?:odsetek|zarobi\p{L}*|dostan\p{L}*)|wie viel zinsen|wieviel zinsen|zinsen (?:bekomme|erhalte)|कितना ब्याज|ब्याज कितना|کتنا سود|کتنا منافع|سود کتنا/iu;

const ASKS_FOR_AGE = /ile (?:ma|mia[łl]\p{L}*) lat|how old|wie alt|उम्र|عمر/iu;

const ASKS_PER_PERIOD =
  /pro (?:monat|jahr|tag)|per (?:month|year|day)|a month|monthly|miesi[eę]cznie|na miesi[aą]c|rocznie|प्रति (?:माह|महीने)|ماہانہ/iu;

const PRICED_QUANTITY =
  /(?<![\d.,])(?:[2-9]|\d{2,})(?:[.,]\d+)?\s*(?:kwh|kg|g|l|litr\p{L}*|lit(?:er|re)s?|gram\p{L}*|st(?:ü|ue)ck|sztuk\p{L}*|tickets?|bilet\p{L}*|dollars?|usd|eur|euro|zł|pln|tolas?|लीटर|ग्राम|किलो|डॉलर|तोला|तोले|ڈالر|روپے|لیٹر|گرام|تولہ|تولے)(?![\p{L}])/iu;

export const asksToCompute = (question: string): boolean =>
  [
    ASKS_TO_COMPUTE,
    ASKS_FOR_PERCENTAGE,
    ASKS_FOR_CONVERSION,
    ASKS_FOR_CLOCK_TIME,
    ASKS_WHEN_IT_PAYS_OFF,
    ASKS_FOR_AGE,
    ASKS_FOR_INTEREST_OR_EARNINGS,
    ASKS_PER_PERIOD,
    PRICED_QUANTITY,
  ].some((pattern) => pattern.test(question));

const readingChecksFor = (
  question: string,
  uses: { name: string; status: string }[],
  convertsTime: boolean
): string[] => {
  if (uses.length > 0) {
    const reading = answeredWithoutReading(uses);
    return reading ? [reading] : [];
  }
  if (convertsTime) return [];
  return asksForInformation(question) && !asksAboutSomethingNearby(question)
    ? [SEARCH_BEFORE_ANSWERING, SEARCH_NOW]
    : [];
};

type CheckedUse = { name: string; status: string; argument?: string };

export const convertTimeForPlace = (place: string): string =>
  `The question asks about ${place}, and no convert_time call above is for ${place}. Call convert_time with to = ${place}, with the same from and time as before, then answer.`;

const placeLeftOut = (question: string, uses: CheckedUse[]): string | null => {
  const converted = new Set(
    uses
      .filter((use) => use.name === 'convert_time' && use.status === 'ok')
      .flatMap((use) => placesNamedIn(use.argument ?? ''))
      .map((place) => place.zone)
  );
  return (
    placesNamedIn(question).find((place) => !converted.has(place.zone))?.name ??
    null
  );
};

const timeCheckFor = (question: string, uses: CheckedUse[]) => {
  if (!uses.some((use) => use.name === 'convert_time')) {
    return CONVERT_TIME_BEFORE_ANSWERING;
  }
  const argumentsKnown = uses.some(
    (use) => use.name === 'convert_time' && use.argument !== undefined
  );
  const missing = argumentsKnown ? placeLeftOut(question, uses) : null;
  return missing ? convertTimeForPlace(missing) : null;
};

const readSomething = (uses: { name: string; status: string }[]): boolean =>
  uses.some(
    (use) =>
      (use.name === 'open_page' || use.name === 'find_in_page') &&
      use.status === 'ok'
  );

const computeCheckFor = (
  question: string,
  uses: { name: string; status: string }[],
  alreadyAsked: boolean
): string | null => {
  if (!asksToCompute(question)) return null;
  if (uses.some((use) => COMPUTING_TOOLS.has(use.name))) return null;
  return alreadyAsked && readSomething(uses)
    ? COMPUTE_NOW
    : COMPUTE_BEFORE_ANSWERING;
};

export interface AnswerCheckOptions {
  convertsTime?: boolean;
}

export const checkBeforeAnswering = (
  question: string,
  options: AnswerCheckOptions = {}
) => {
  const sent = new Set<string>();
  const convertsTime = options.convertsTime ?? needsTimeConversion(question);
  return (uses: CheckedUse[]): string | null => {
    const reading = readingChecksFor(question, uses, convertsTime).find(
      (check) => !sent.has(check)
    );
    const working = convertsTime
      ? timeCheckFor(question, uses)
      : computeCheckFor(question, uses, sent.has(COMPUTE_BEFORE_ANSWERING));
    const due = [reading ?? null, working].filter(
      (check): check is string => check !== null && !sent.has(check)
    );
    if (due.length === 0) return null;
    due.forEach((check) => sent.add(check));
    return due.join(' ');
  };
};

const FOLLOW_UP_MAX_WORDS = 8;
const FORCED_QUERY_MAX_CHARS = 140;

export const searchQueryFor = (
  question: string,
  earlierUserMessages: string[] = []
): string => {
  const asked = question.trim();
  const previous = [...earlierUserMessages]
    .reverse()
    .find((message) => message.trim() && message.trim() !== asked);
  const standsAlone =
    !previous || asked.split(/\s+/).length > FOLLOW_UP_MAX_WORDS;
  return (standsAlone ? asked : `${previous.trim()} ${asked}`)
    .replace(/[?？؟]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, FORCED_QUERY_MAX_CHARS);
};

export const searchInsteadOfAnswering =
  (
    question: string,
    earlierUserMessages: string[] = [],
    options: AnswerCheckOptions = {}
  ) =>
  (uses: { name: string; status: string }[]): LLMToolCall | null => {
    const convertsTime = options.convertsTime ?? needsTimeConversion(question);
    const shouldSearch =
      uses.length === 0 &&
      !convertsTime &&
      asksForInformation(question) &&
      !isSmallTalk(question) &&
      !asksAboutSomethingNearby(question);
    return shouldSearch
      ? {
          name: 'web_search',
          arguments: { query: searchQueryFor(question, earlierUserMessages) },
        }
      : null;
  };
