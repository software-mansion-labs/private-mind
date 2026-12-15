import type { LFMEmbeddings } from '../lfmEmbeddings';
import { foldForMatching } from '../queryTerms';
import type {
  ExtractedArticle,
  WebSearchProvider,
  WebSearchResult,
  WebSourceDocument,
} from './types';
import {
  anchorRescueQuery,
  isSmallTalk,
  planWebSearch,
  dedupeQueries,
  toKeywordQuery,
  verbatimQueryFor,
  type QueryRewriteFn,
} from './buildSearchQuery';
import { partQueriesFor } from './questionParts';
import { fastPlanWebSearch, isNoSearchRequest } from './fastPlan';
import { capWebSources, isShortHistory } from './firstTurnSourceCap';
import type { ModelProfile } from '../../constants/model-profiles';
import {
  resolveCurrencyQuote,
  type QuoteResolverOptions,
  type ResolvedQuote,
} from './resolvers/currencyQuote';
import {
  enrichWebResults,
  type ArticleFetcher,
  type EnrichPageEvent,
} from './enrichResults';
import {
  createWebEmbeddingCache,
  retrieveWebPassages,
  type WebRetrievalQuery,
} from './transientRetrieval';
import {
  evaluateWebRetrieval,
  type RetrievalEvaluation,
  type RetrievalLabel,
  type WebRetrievalSignals,
} from './retrievalEvaluator';
import {
  analyzeSourceAgreement,
  type SourceAgreement,
} from './sourceAgreement';
import { webResultsToContext } from './webResultsToContext';
import { hostname } from './hostname';
import { namesATimePeriod } from './timePeriod';
import { unnamedSubjects } from './subjectNaming';
import { recordWebSearchTrace } from './searchTrace';
import type { WebIntentKind } from './intentKind';
import { dedupeByBody, listingFingerprint } from './fingerprint';
import { fairRankByListingRelevance, scopeYearsOf } from './listingRelevance';
import { promoteTitleConsensus } from './titleConsensus';
import { promoteVerifiedProducts } from './promoteVerified';
import { pageCache, serpCache } from './cache/webCache';
import { extractWebPage, isPdfUrl } from './url/pdfArticle';
import {
  linkIntentsOf,
  linksWorthOpening,
  pageIsAlreadyOnIntent,
} from './followLinks';
import type { FetchFailure, FetchFailureReason } from './fetchFailure';
import { isForeignScript } from './resultScript';
import {
  expectedAnswerShape,
  pagesHoldAnswerShape,
  refinedKeywordQuery,
  type AnswerShape,
} from './answerShape';
import { englishQueryFor } from './englishQuery';
import {
  askWhetherNotesAnswer,
  type SufficiencyVerdict,
} from './sufficiencyCheck';
import { topKForBudget } from './retrievalBudget';
import { demoteUnaskedVariants } from './variantMatch';
import {
  planFetchRecovery,
  promotePrimarySources,
  type RecoveryStrategy,
} from './fetchRecovery';
import {
  WEB_ADAPTIVE_ENRICH,
  WEB_AGREEMENT_ENABLED,
  WEB_ENRICH_WAVE_FIRST,
  WEB_ENRICH_WAVE_STEP,
  WEB_FETCH_TOP_N_CONTENT,
  WEB_MIN_SAME_SCRIPT_RESULTS,
  WEB_VERBATIM_MIN_RESULTS,
  WEB_QUERY_GATE,
  WEB_QUERY_REWRITE,
  WEB_FOLLOW_LINKS,
  WEB_FOLLOW_MAX_LINKS,
  WEB_RECOVERY_ENABLED,
  WEB_RECOVERY_MAX_RESULTS,
  WEB_RETRIEVAL_FETCH_TOP_N,
  WEB_SEARCH_MAX_RESULTS,
  WEB_PAGE_CACHE_MIN_COST,
  SEARCH_REGION_BY_LANGUAGE,
  WEB_ANSWER_SHAPE_MAX_PAGES,
  WEB_DEEP_EXTRA_PAGES,
  WEB_DEEP_MAX_STEPS,
  WEB_MODEL_SUFFICIENCY_CHECK,
  WEB_SEARCH_DEEP_RESULTS,
  WEB_SUFFICIENCY_MAX_CHECKS,
  WEB_SUFFICIENCY_NOTES_CHARS,
  WEB_REFINED_QUERY_MAX_TERMS,
} from '../../constants/web';
import { detectQuestionLanguage } from '../questionLanguage';
import { sourceBlock } from '../contextUtils';
import type { WebPageTiming, WebTimings } from '../../database/chatRepository';
import { neutralizeDelimiters } from './security/untrustedContent';

export interface WebSearchProgressEvent {
  type:
    | 'objectives'
    | 'searching'
    | 'found'
    | 'reading'
    | 'fetched'
    | 'failed'
    | 'ranking'
    | 'done'
    | 'weak'
    | 'offline'
    | 'skipped'
    | 'recovering'
    | 'timeout'
    | 'slow';
  query?: string;
  host?: string;
  url?: string;
  title?: string;
  round?: number;
  reason?: FetchFailureReason;
  readsConversation?: boolean;
}

export interface RunWebSearchInput {
  query: string;
  history: { role: string; content: string }[];
  digest?: string;
  provider: WebSearchProvider;
  embeddings: LFMEmbeddings | null;
  embeddingModelReady: boolean;
  generate: QueryRewriteFn;
  onProgress?: (event: WebSearchProgressEvent) => void;
  signal?: AbortSignal;
  today?: string;
  profile?: ModelProfile;
  contextOffset?: number;
  contextCharBudget?: number;
  isOnline?: () => Promise<boolean>;
  isolateEmbeddings?: <T>(operation: () => Promise<T>) => Promise<T>;
  lowMemory?: boolean;
  fetchArticle?: ArticleFetcher;
  useCache?: boolean;
  searchTimeoutMs?: number;
  answersFromDocument?: boolean;
  resolveQuote?: (
    query: string,
    options: QuoteResolverOptions
  ) => Promise<ResolvedQuote | undefined>;
}

export interface FollowedLinkTelemetry {
  from: string;
  url: string;
  text: string;
  ok: boolean;
  kind: 'pdf' | 'page';
}

export interface WebRoundTelemetry {
  round: number;
  queries: string[];
  resultCount: number;
  contentCount: number;
  confidence: number;
  label: RetrievalLabel;
  enrichedPages: number;
  enrichWaves: number;
  independentHosts: number;
  corroboratedClaims: number;
}

export interface WebSearchTelemetry {
  needsSearch: boolean;
  unnamedSubjects?: string[];
  skippedReason?:
    'gated' | 'no-search-request' | 'provider-not-ready' | 'offline';
  aborted?: 'timeout' | 'stopped';
  intent: string;
  intentKind?: WebIntentKind;
  plannedQueries: string[];
  rounds: WebRoundTelemetry[];
  providerCalls: number;
  enginesTried: string[];
  finalConfidence: number;
  finalLabel: RetrievalLabel;
  agreement: SourceAgreement;
  fetchFailures: FetchFailure[];
  recovery: RecoveryStrategy[];
  timings?: WebTimings;
  droppedByCap?: number;
  englishQuery?: string;
  answerShape?: AnswerShape;
  answerMissingAfterRound1?: boolean;
  sufficiency?: SufficiencyVerdict[];
  deeperPages?: number;
  followed?: FollowedLinkTelemetry[];
}

export interface RunWebSearchResult {
  context: string[];
  sourceDocuments: WebSourceDocument[];
  telemetry: WebSearchTelemetry;
}

const contentCountOf = (results: WebSearchResult[]): number =>
  results.filter((result) => result.content?.trim()).length;

const matchesSiteRestriction = (url: string, domain: string): boolean => {
  const host = hostname(url);
  return host === domain || host.endsWith(`.${domain}`);
};

const logDevWebSearch = (label: string, payload: object): void => {
  if (__DEV__) console.log(`${label} ${JSON.stringify(payload)}`);
};

const NO_AGREEMENT: SourceAgreement = {
  independentHosts: 0,
  repeatedHostResults: 0,
  corroborated: [],
  singleSourced: [],
  agreementRatio: 0,
};

const searchWithCleanup = async (
  input: RunWebSearchInput,
  cleanups: (() => void)[]
): Promise<RunWebSearchResult> => {
  const {
    query,
    history,
    provider,
    embeddings,
    embeddingModelReady,
    generate,
    onProgress,
    signal: stopSignal,
  } = input;
  const emit = (event: WebSearchProgressEvent): void => onProgress?.(event);
  const useEmbeddings =
    !!embeddings &&
    embeddingModelReady &&
    !input.lowMemory &&
    (input.profile?.webEmbeddingRetrieval ?? true);

  let providerCalls = 0;
  let semanticQueryUsed: string | undefined;
  const candidates: string[] = [];
  const attempted = new Set<string>();
  const enrichedByUrl = new Map<string, WebSearchResult>();

  const useCache = input.useCache ?? false;
  const baseFetchArticle = input.fetchArticle ?? extractWebPage;
  const timings: WebTimings = { searches: [], pages: [], embedRankMs: 0 };
  const fetchTimed = async (
    url: string,
    timeoutMs: number,
    abort: AbortSignal | undefined,
    page: WebPageTiming
  ): Promise<ExtractedArticle> => {
    const recordExtract = (ms: number): void => {
      page.extractMs = ms;
    };
    if (!useCache) {
      return baseFetchArticle(url, timeoutMs, abort, recordExtract);
    }
    const hit = pageCache.get(url);
    if (hit) {
      page.cached = true;
      return hit;
    }
    const article = await baseFetchArticle(
      url,
      timeoutMs,
      abort,
      recordExtract
    );
    if (article.text.trim()) {
      pageCache.set(
        url,
        article,
        Math.max(article.text.length, WEB_PAGE_CACHE_MIN_COST)
      );
    }
    return article;
  };
  const fetchArticle: ArticleFetcher = async (url, timeoutMs, abort) => {
    const page: WebPageTiming = { host: hostname(url), ms: 0 };
    const fetchStartedAt = Date.now();
    try {
      return await fetchTimed(url, timeoutMs, abort, page);
    } finally {
      page.ms = Date.now() - fetchStartedAt;
      timings.pages.push(page);
    }
  };

  const telemetry: WebSearchTelemetry = {
    needsSearch: true,
    intent: '',
    plannedQueries: [],
    rounds: [],
    providerCalls: 0,
    enginesTried: [],
    finalConfidence: 0,
    finalLabel: 'incorrect',
    agreement: NO_AGREEMENT,
    fetchFailures: [],
    recovery: [],
    timings,
  };
  const empty = (reason: WebSearchTelemetry['skippedReason']) => ({
    context: [] as string[],
    sourceDocuments: [] as WebSourceDocument[],
    telemetry: { ...telemetry, skippedReason: reason },
  });

  if (input.isOnline && !(await input.isOnline())) {
    emit({ type: 'offline' });
    return empty('offline');
  }

  if (isSmallTalk(query)) {
    emit({ type: 'skipped' });
    return empty('gated');
  }

  const resolveQuote = input.resolveQuote ?? resolveCurrencyQuote;
  const quote = await resolveQuote(query, {
    ...(input.signal ? { signal: input.signal } : {}),
  });
  if (quote) {
    emit({ type: 'reading', url: quote.sourceUrl, title: quote.sourceTitle });
    emit({ type: 'done' });
    return {
      context: [
        sourceBlock(
          0,
          neutralizeDelimiters(quote.sourceTitle),
          neutralizeDelimiters(quote.text)
        ),
      ],
      sourceDocuments: [
        {
          kind: 'web',
          name: quote.sourceTitle,
          url: quote.sourceUrl,
          passage: quote.text,
          used: true,
          read: true,
          ordinal: 1,
        },
      ],
      telemetry: {
        ...telemetry,
        intent: quote.id,
        finalConfidence: 1,
        finalLabel: 'correct',
      },
    };
  }

  if (isNoSearchRequest(query)) {
    telemetry.needsSearch = false;
    emit({ type: 'skipped' });
    return empty('no-search-request');
  }

  emit({ type: 'objectives' });

  const asksAboutThePresent = !namesATimePeriod(query);
  const presentYear = (input.today ?? '').slice(0, 4);

  const plannerStartedAt = Date.now();
  const plannerRewrites = input.profile
    ? input.profile.webPlanner === 'llm'
    : WEB_QUERY_REWRITE;
  const fastPlan = plannerRewrites
    ? fastPlanWebSearch(query, history, { digest: input.digest })
    : null;
  const plan =
    fastPlan ??
    (await planWebSearch(query, history, generate, {
      ...(input.today ? { today: input.today } : {}),
      ...(input.profile ? { rewrite: input.profile.webPlanner === 'llm' } : {}),
      ...(input.digest ? { digest: input.digest } : {}),
    }));
  timings.plannerMs = Date.now() - plannerStartedAt;
  if (plannerRewrites) timings.planner = fastPlan ? 'fast' : 'llm';
  const candidatePages =
    input.profile?.webCandidatePages ?? WEB_SEARCH_MAX_RESULTS;
  let baseQueries = dedupeQueries(plan.queries);
  const splitsIntoParts =
    (input.profile?.webSplitQuestionParts ?? true) && baseQueries.length === 1;
  const partQueries = splitsIntoParts
    ? partQueriesFor(query, baseQueries[0]!, toKeywordQuery)
    : [];
  if (partQueries.length >= 2) {
    baseQueries = dedupeQueries([...partQueries, ...baseQueries]);
  }
  telemetry.needsSearch = plan.needsSearch;
  telemetry.intent = plan.intent;
  telemetry.intentKind = plan.kind;
  logDevWebSearch('Web search plan', {
    needsSearch: plan.needsSearch,
    kind: plan.kind,
    intent: plan.intent,
    queries: baseQueries,
    expects: plan.expects ?? [],
  });
  telemetry.plannedQueries = baseQueries;
  const rankingQuery = plan.intent ? `${query} ${plan.intent}` : query;
  const shouldSearch = WEB_QUERY_GATE
    ? plan.needsSearch && plan.queries.length > 0
    : true;

  if (!shouldSearch) {
    emit({ type: 'skipped' });
    return empty('gated');
  }
  if (provider.isReady && !provider.isReady()) {
    console.warn('Web search skipped: provider not ready');
    return empty('provider-not-ready');
  }

  const englishQuery = plannerRewrites
    ? await englishQueryFor(query, generate)
    : null;
  if (englishQuery) {
    baseQueries = dedupeQueries([...baseQueries, englishQuery]);
    telemetry.plannedQueries = baseQueries;
    telemetry.englishQuery = englishQuery;
  }
  const answerShape = expectedAnswerShape(query);
  if (answerShape) telemetry.answerShape = answerShape;
  const shapeQuestions = englishQuery ? [query, englishQuery] : [query];
  const lacksExpectedAnswer = (results: WebSearchResult[]): boolean =>
    answerShape !== null &&
    !pagesHoldAnswerShape(results, answerShape, shapeQuestions);

  const run = new AbortController();
  const signal = run.signal;
  const abortRun = (reason: NonNullable<WebSearchTelemetry['aborted']>) => {
    if (signal.aborted) return;
    telemetry.aborted = reason;
    if (reason === 'timeout') emit({ type: 'timeout' });
    run.abort();
  };
  if (stopSignal?.aborted) abortRun('stopped');
  const onStop = () => abortRun('stopped');
  stopSignal?.addEventListener('abort', onStop, { once: true });
  const deadline =
    input.searchTimeoutMs !== undefined
      ? setTimeout(() => abortRun('timeout'), input.searchTimeoutMs)
      : undefined;
  cleanups.push(() => {
    clearTimeout(deadline);
    stopSignal?.removeEventListener('abort', onStop);
  });

  const runQueries = async (
    queries: string[],
    round: number,
    seen: Set<string>
  ): Promise<WebSearchResult[][]> => {
    const out: WebSearchResult[][] = [];
    for (const q of queries) {
      const perQuery: WebSearchResult[] = [];
      out.push(perQuery);
      if (signal?.aborted) break;
      emit({ type: 'searching', query: q, round });
      try {
        const cached = useCache ? serpCache.get(q) : undefined;
        let found: WebSearchResult[];
        const searchStartedAt = Date.now();
        if (cached) {
          found = cached;
          timings.searches.push({ query: q, ms: 0, cached: true });
        } else {
          providerCalls += 1;
          const region =
            SEARCH_REGION_BY_LANGUAGE[detectQuestionLanguage(q)?.code ?? ''];
          found = await provider.search(q, {
            maxResults: Math.max(candidatePages, WEB_SEARCH_DEEP_RESULTS),
            ...(signal ? { signal } : {}),
            ...(region ? { region } : {}),
            onEngine: (engine) => {
              if (!telemetry.enginesTried.includes(engine.id)) {
                telemetry.enginesTried.push(engine.id);
              }
            },
          });
          timings.searches.push({ query: q, ms: Date.now() - searchStartedAt });
          if (useCache && found.length > 0) serpCache.set(q, found);
        }
        for (const item of found) {
          if (!item.url) continue;
          if (
            plan.siteRestriction &&
            !matchesSiteRestriction(item.url, plan.siteRestriction)
          ) {
            continue;
          }
          const listing = listingFingerprint(item);
          const keys = [`u:${item.url}`, ...(listing ? [`l:${listing}`] : [])];
          if (keys.some((key) => seen.has(key))) continue;
          keys.forEach((key) => seen.add(key));
          candidates.push(item.url);
          perQuery.push({ ...item, sourceQuery: q });
          emit({
            type: 'found',
            url: item.url,
            host: hostname(item.url),
            ...(item.title ? { title: item.title } : {}),
            round,
          });
        }
      } catch (error) {
        console.warn('Web query failed', q, error);
      }
    }
    return out;
  };

  const maxEnrich = useEmbeddings
    ? (input.profile?.webRetrievalFetchTopN ?? WEB_RETRIEVAL_FETCH_TOP_N)
    : Math.max(
        input.profile?.webFetchTopNContent ?? WEB_FETCH_TOP_N_CONTENT,
        answerShape ? WEB_ANSWER_SHAPE_MAX_PAGES : 0
      );
  const embeddingCache = createWebEmbeddingCache();

  const onPage = (page: EnrichPageEvent): void => {
    attempted.add(page.url);
    if (!page.ok && page.reason) {
      telemetry.fetchFailures.push({
        url: page.url,
        host: page.host,
        reason: page.reason,
      });
    }
    emit({
      type: page.ok ? 'fetched' : 'failed',
      host: page.host,
      url: page.url,
      ...(page.reason ? { reason: page.reason } : {}),
    });
  };

  const score = async (
    enriched: WebSearchResult[],
    resultCount: number,
    embed = useEmbeddings
  ): Promise<{
    grounded: WebSearchResult[];
    evaluation: RetrievalEvaluation;
    contentCount: number;
    agreement: SourceAgreement;
  }> => {
    const scoreStartedAt = Date.now();
    let grounded = enriched;
    let signals: WebRetrievalSignals | null = null;
    emit({ type: 'ranking' });
    if (embed) {
      const retrievalQuery: WebRetrievalQuery = {
        semanticQuery: plan.intent ? `${plan.intent}. ${query}` : query,
        keywordQuery: baseQueries.join(' '),
      };
      semanticQueryUsed = retrievalQuery.semanticQuery;
      const runRetrieval = () =>
        embeddings!.runWithLoadedModel(() =>
          retrieveWebPassages(
            enriched,
            retrievalQuery,
            embeddings!,
            embeddingCache,
            signal,
            topKForBudget(
              input.contextCharBudget,
              input.profile?.webRetrievalTopK
            )
          )
        );
      const retrieval = await (input.isolateEmbeddings
        ? input.isolateEmbeddings(runRetrieval)
        : runRetrieval());
      grounded = retrieval.results;
      signals = retrieval.signals;
    }

    const contentCount = contentCountOf(grounded);
    const agreement = WEB_AGREEMENT_ENABLED
      ? analyzeSourceAgreement(grounded)
      : NO_AGREEMENT;
    const evaluation = evaluateWebRetrieval({
      resultCount,
      contentCount,
      retrieval: signals,
      agreement: WEB_AGREEMENT_ENABLED ? agreement : null,
    });
    timings.embedRankMs += Date.now() - scoreStartedAt;
    return { grounded, evaluation, contentCount, agreement };
  };

  const groundAndEvaluate = async (
    groups: WebSearchResult[][],
    cap: number,
    {
      singleWave = false,
      embed = useEmbeddings,
      firstWave = WEB_ENRICH_WAVE_FIRST,
      maxPages = maxEnrich,
    } = {}
  ): Promise<{
    grounded: WebSearchResult[];
    evaluation: RetrievalEvaluation;
    contentCount: number;
    agreement: SourceAgreement;
    enrichedPages: number;
    waves: number;
  }> => {
    const capped = fairRankByListingRelevance(groups, rankingQuery, cap, {
      kind: plan.kind,
      scopeYears: scopeYearsOf([...baseQueries, query]),
      currentState: asksAboutThePresent,
      ...(asksAboutThePresent && presentYear ? { freshYear: presentYear } : {}),
    });
    let enriched = capped;
    let target = WEB_ADAPTIVE_ENRICH
      ? Math.min(Math.max(1, firstWave), maxPages)
      : maxPages;
    let waves = 0;
    let spent = 0;

    const runWave = async () => {
      emit({ type: 'reading' });
      let readThisWave = 0;
      enriched = dedupeByBody(
        await enrichWebResults(
          enriched,
          Math.max(0, target - spent),
          (page) => {
            if (page.ok) readThisWave += 1;
            onPage(page);
          },
          attempted,
          fetchArticle,
          signal,
          input.lowMemory
        )
      );
      spent += readThisWave;
      for (const result of enriched) {
        if (result.content?.trim()) enrichedByUrl.set(result.url, result);
      }
      waves += 1;
      return score(enriched, capped.length, embed);
    };

    const hasUntriedPageInReach = (): boolean =>
      enriched.some(
        (result) => !result.content?.trim() && !attempted.has(result.url)
      );

    let outcome = await runWave();
    const shouldWiden = (): boolean =>
      WEB_ADAPTIVE_ENRICH &&
      !singleWave &&
      (outcome.evaluation.shouldCorrect || lacksExpectedAnswer(enriched)) &&
      target < maxPages &&
      !signal?.aborted &&
      hasUntriedPageInReach();

    while (shouldWiden()) {
      target = Math.min(target + WEB_ENRICH_WAVE_STEP, maxPages);
      outcome = await runWave();
    }
    return { ...outcome, enrichedPages: target, waves };
  };

  const seen = new Set<string>();
  const dropForeignScript = <T extends WebSearchResult>(group: T[]): T[] => {
    const sameScript: T[] = [];
    const foreign: T[] = [];
    for (const item of group) {
      const text = `${item.title} ${item.snippet ?? ''}`;
      (isForeignScript(text, query) ? foreign : sameScript).push(item);
    }
    if (foreign.length === 0) return sameScript;
    return sameScript.length >= WEB_MIN_SAME_SCRIPT_RESULTS
      ? sameScript
      : [...sameScript, ...foreign];
  };
  const keepEnglishResults =
    (queries: string[]) =>
    (group: WebSearchResult[], index: number): WebSearchResult[] =>
      englishQuery && queries[index] === englishQuery
        ? group
        : dropForeignScript(group);
  let foundGroups = (await runQueries(baseQueries, 1, seen)).map(
    keepEnglishResults(baseQueries)
  );
  const verbatim = verbatimQueryFor(query, baseQueries);
  if (
    verbatim &&
    foundGroups.flat().length < WEB_VERBATIM_MIN_RESULTS &&
    !signal?.aborted
  ) {
    const rescued = (await runQueries([verbatim], 1, seen)).map(
      dropForeignScript
    );
    foundGroups = [...foundGroups, ...rescued];
    baseQueries = [...baseQueries, verbatim];
    telemetry.plannedQueries = baseQueries;
  }
  const anchorRescue = anchorRescueQuery(query, plan.expects);
  const zeroResultRescues = dedupeQueries([
    ...(plan.fallbackQueries ?? []),
    ...(anchorRescue ? [anchorRescue] : []),
  ]).filter(
    (candidate) =>
      !baseQueries.some(
        (tried) => foldForMatching(tried) === foldForMatching(candidate)
      )
  );
  if (
    foundGroups.flat().length === 0 &&
    zeroResultRescues.length > 0 &&
    !signal?.aborted
  ) {
    const rescued = (await runQueries(zeroResultRescues, 1, seen)).map(
      dropForeignScript
    );
    foundGroups = [...foundGroups, ...rescued];
    baseQueries = [...baseQueries, ...zeroResultRescues];
    telemetry.plannedQueries = baseQueries;
  }
  const primaryGroups = foundGroups.map((group) =>
    group.slice(0, candidatePages)
  );
  const found = primaryGroups.flat();
  const outcome = await groundAndEvaluate(primaryGroups, candidatePages, {
    firstWave: Math.max(WEB_ENRICH_WAVE_FIRST, partQueries.length),
  });

  let finalResults = outcome.grounded;
  let evaluation = outcome.evaluation;
  let agreement = outcome.agreement;
  telemetry.rounds.push({
    round: 1,
    queries: baseQueries,
    resultCount: found.length,
    contentCount: outcome.contentCount,
    confidence: outcome.evaluation.confidence,
    label: outcome.evaluation.label,
    enrichedPages: outcome.enrichedPages,
    enrichWaves: outcome.waves,
    independentHosts: outcome.agreement.independentHosts,
    corroboratedClaims: outcome.agreement.corroborated.length,
  });

  const answerMissing = lacksExpectedAnswer([
    ...found,
    ...enrichedByUrl.values(),
  ]);
  if (answerShape) telemetry.answerMissingAfterRound1 = answerMissing;

  const withReadContent = (results: WebSearchResult[]): WebSearchResult[] =>
    results.map((result) => enrichedByUrl.get(result.url) ?? result);
  const modelFindsAnswer = async (
    results: WebSearchResult[]
  ): Promise<boolean> => {
    const checks = telemetry.sufficiency ?? [];
    if (
      !WEB_MODEL_SUFFICIENCY_CHECK ||
      !plannerRewrites ||
      checks.length >= WEB_SUFFICIENCY_MAX_CHECKS ||
      signal?.aborted
    ) {
      return true;
    }
    const notes = webResultsToContext(
      results,
      query,
      0,
      WEB_SUFFICIENCY_NOTES_CHARS,
      { displayQuery: query, expects: plan.expects, intent: plan.kind }
    ).context.join('\n\n');
    const verdict = await askWhetherNotesAnswer(query, notes, generate);
    telemetry.sufficiency = [...checks, verdict];
    return verdict !== 'no';
  };
  const stillMissing = async (): Promise<boolean> =>
    answerShape
      ? lacksExpectedAnswer([...foundGroups.flat(), ...enrichedByUrl.values()])
      : !(await modelFindsAnswer(finalResults));

  let missingAnswer = answerShape ? answerMissing : await stillMissing();
  const hasUnreadReserve = (): boolean =>
    foundGroups
      .flat()
      .some((result) => !attempted.has(result.url) && !result.content);
  for (
    let step = 0;
    missingAnswer &&
    step < WEB_DEEP_MAX_STEPS &&
    hasUnreadReserve() &&
    !signal?.aborted;
    step++
  ) {
    const pagesBefore = enrichedByUrl.size;
    const deeper = await groundAndEvaluate(
      foundGroups,
      WEB_SEARCH_DEEP_RESULTS,
      {
        singleWave: true,
        embed: false,
        firstWave: WEB_DEEP_EXTRA_PAGES,
        maxPages: WEB_DEEP_EXTRA_PAGES,
      }
    );
    telemetry.deeperPages =
      (telemetry.deeperPages ?? 0) + enrichedByUrl.size - pagesBefore;
    const merged = dedupeByBody(
      withReadContent([...finalResults, ...deeper.grounded])
    );
    const rescored = await score(merged, merged.length);
    finalResults = rescored.grounded;
    evaluation = rescored.evaluation;
    agreement = rescored.agreement;
    missingAnswer = await stillMissing();
  }

  const followLinksWave = async (): Promise<void> => {
    const readPages = withReadContent(finalResults).filter((result) =>
      result.content?.trim()
    );
    const intents = linkIntentsOf(query);
    const intentReached = readPages.some((page) =>
      pageIsAlreadyOnIntent(page, intents)
    );
    if (!missingAnswer && (intents.length === 0 || intentReached)) return;
    const chosen = linksWorthOpening({
      question: query,
      queries: baseQueries,
      pages: readPages,
      intents,
      skip: attempted,
      max: WEB_FOLLOW_MAX_LINKS,
    });
    if (chosen.length === 0) return;
    const outcomes = new Map<string, boolean>();
    const opened = await enrichWebResults(
      chosen.map((link) => ({
        title: link.text,
        url: link.url,
        snippet: '',
        followedFrom: link.from,
      })),
      chosen.length,
      (page) => {
        outcomes.set(page.url, page.ok);
        onPage(page);
      },
      attempted,
      fetchArticle,
      signal,
      input.lowMemory
    );
    telemetry.followed = chosen.map((link) => ({
      from: link.from,
      url: link.url,
      text: link.text,
      ok: outcomes.get(link.url) ?? false,
      kind: isPdfUrl(link.url) ? 'pdf' : 'page',
    }));
    const followed = opened.filter((result) => result.content?.trim());
    if (followed.length === 0) return;
    followed.forEach((result) => enrichedByUrl.set(result.url, result));
    const withFollowed = withReadContent(finalResults).flatMap((result) => [
      result,
      ...followed.filter((page) => page.followedFrom === result.url),
    ]);
    const orphans = followed.filter((page) => !withFollowed.includes(page));
    const merged = dedupeByBody([...withFollowed, ...orphans]);
    const rescored = await score(merged, merged.length);
    finalResults = rescored.grounded;
    evaluation = rescored.evaluation;
    agreement = rescored.agreement;
    missingAnswer = await stillMissing();
  };
  if (WEB_FOLLOW_LINKS && !signal?.aborted) await followLinksWave();

  if (WEB_RECOVERY_ENABLED && !signal?.aborted) {
    const recovery = planFetchRecovery({
      query,
      ...(plan.intent ? { intent: plan.intent } : {}),
      failures: telemetry.fetchFailures,
      triedQueries: baseQueries,
      needsMore:
        outcome.contentCount === 0 || evaluation.shouldCorrect || missingAnswer,
      ...(missingAnswer
        ? {
            refinedQuery: refinedKeywordQuery(
              englishQuery ?? query,
              WEB_REFINED_QUERY_MAX_TERMS
            ),
          }
        : {}),
    });
    telemetry.recovery = recovery.strategies;
    if (recovery.strategies.length > 0) {
      const recoveryQueries = recovery.strategies.map(
        (strategy) => strategy.query
      );
      emit({ type: 'recovering', round: 2 });
      const deadHosts = new Set(recovery.deadHosts);
      const keepRecovered = keepEnglishResults(
        recovery.strategies.map((strategy) =>
          strategy.kind === 'refine' && englishQuery
            ? englishQuery
            : strategy.query
        )
      );
      const recoveryGroups = (await runQueries(recoveryQueries, 2, seen)).map(
        (group, index) =>
          promotePrimarySources(
            keepRecovered(group.slice(0, candidatePages), index).filter(
              (item) => !deadHosts.has(hostname(item.url))
            ),
            recovery.subject
          )
      );
      const recovered = recoveryGroups.flat();
      if (recovered.length > 0) {
        const second = await groundAndEvaluate(
          recoveryGroups,
          WEB_RECOVERY_MAX_RESULTS,
          { singleWave: true, embed: false }
        );
        const merged = dedupeByBody(
          [...finalResults, ...second.grounded].map(
            (result) => enrichedByUrl.get(result.url) ?? result
          )
        );
        const rescored = await score(merged, merged.length);
        telemetry.rounds.push({
          round: 2,
          queries: recoveryQueries,
          resultCount: recovered.length,
          contentCount: rescored.contentCount,
          confidence: rescored.evaluation.confidence,
          label: rescored.evaluation.label,
          enrichedPages: second.enrichedPages,
          enrichWaves: second.waves,
          independentHosts: rescored.agreement.independentHosts,
          corroboratedClaims: rescored.agreement.corroborated.length,
        });
        finalResults = rescored.grounded;
        evaluation = rescored.evaluation;
        agreement = rescored.agreement;
      }
    }
  }

  finalResults = promoteVerifiedProducts(
    demoteUnaskedVariants(promoteTitleConsensus(finalResults, query), query)
  );

  if (evaluation.shouldCorrect && finalResults.length > 0) {
    emit({ type: 'weak' });
  }
  emit({ type: 'done' });
  telemetry.providerCalls = providerCalls;
  telemetry.finalConfidence = evaluation.confidence;
  telemetry.finalLabel = evaluation.label;
  telemetry.agreement = agreement;
  logDevWebSearch('Web search outcome', {
    results: finalResults.length,
    withContent: contentCountOf(finalResults),
    confidence: Number(evaluation.confidence.toFixed(2)),
    label: evaluation.label,
    aborted: telemetry.aborted ?? null,
    enginesTried: telemetry.enginesTried,
    plannedQueries: baseQueries,
    rounds: telemetry.rounds.map((round) => ({
      queries: round.queries,
      results: round.resultCount,
      withContent: round.contentCount,
      label: round.label,
    })),
    fetchFailures: telemetry.fetchFailures.map(
      (failure) => `${failure.host}:${failure.reason}`
    ),
  });

  const extractedByUrl = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [url, result] of enrichedByUrl) {
      if (result.content) out[url] = result.content;
    }
    return out;
  };

  if (finalResults.length === 0) {
    recordWebSearchTrace({
      question: query,
      expects: plan.expects,
      planQueries: plan.queries,
      candidates,
      extracted: extractedByUrl(),
      ...(semanticQueryUsed ? { retrievalQuery: semanticQueryUsed } : {}),
      ...(input.contextCharBudget ? { budget: input.contextCharBudget } : {}),
      contextOffset: input.contextOffset ?? 0,
      results: [],
      context: [],
      telemetry,
    });
    return { context: [], sourceDocuments: [], telemetry };
  }

  const fetchedText = finalResults
    .map(
      (result) =>
        `${result.title} ${result.snippet ?? ''} ${result.content ?? ''}`
    )
    .concat(Object.values(extractedByUrl()))
    .join(' ');
  const missingSubjects = unnamedSubjects(query, fetchedText);
  if (missingSubjects.length > 0) {
    telemetry.unnamedSubjects = missingSubjects;
    recordWebSearchTrace({
      question: query,
      expects: plan.expects,
      planQueries: plan.queries,
      candidates,
      extracted: extractedByUrl(),
      ...(semanticQueryUsed ? { retrievalQuery: semanticQueryUsed } : {}),
      ...(input.contextCharBudget ? { budget: input.contextCharBudget } : {}),
      contextOffset: input.contextOffset ?? 0,
      results: finalResults,
      context: [],
      telemetry,
    });
    return { context: [], sourceDocuments: [], telemetry };
  }

  const label =
    baseQueries.length > 1 ? baseQueries.join(' + ') : baseQueries[0];
  const builtWeb = webResultsToContext(
    finalResults,
    label,
    input.contextOffset ?? 0,
    input.contextCharBudget,
    {
      labelSubQueries: plan.queries.length > 1,
      expects: plan.expects,
      displayQuery: query,
      intent: plan.kind,
    }
  );
  const capped =
    !input.answersFromDocument && isShortHistory(history)
      ? capWebSources(builtWeb)
      : null;
  const web = capped ?? builtWeb;
  if (capped) telemetry.droppedByCap = capped.dropped;
  recordWebSearchTrace({
    question: query,
    expects: plan.expects,
    planQueries: plan.queries,
    candidates,
    extracted: extractedByUrl(),
    ...(semanticQueryUsed ? { retrievalQuery: semanticQueryUsed } : {}),
    ...(input.contextCharBudget ? { budget: input.contextCharBudget } : {}),
    contextOffset: input.contextOffset ?? 0,
    results: finalResults,
    context: web.context,
    telemetry,
  });
  return {
    context: web.context,
    sourceDocuments: web.sourceDocuments,
    telemetry,
  };
};

export const runWebSearch = async (
  input: RunWebSearchInput
): Promise<RunWebSearchResult> => {
  const cleanups: (() => void)[] = [];
  try {
    return await searchWithCleanup(input, cleanups);
  } finally {
    for (const cleanup of cleanups) cleanup();
  }
};
