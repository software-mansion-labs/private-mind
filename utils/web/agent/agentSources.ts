import type { SourceDocument } from '../../../database/chatRepository';
import type { WebSearchResult, WebSourceDocument } from '../types';
import type { AgentPage } from './agentPage';
import { pricesIn, textHoldsPrice } from './answerFigures';

export const AGENT_SOURCES_MAX = 6;
const PASSAGE_MAX_CHARS = 300;
const PRICE_WINDOWS_MAX = 3;
const PRICE_WINDOW_LINES = 1;
const PRICE_WINDOW_MAX_CHARS = 200;
const CITED_PASSAGE_MAX_CHARS = 600;

const lineHoldingPrice = (lines: string[], price: number): number =>
  lines.findIndex((line, index) =>
    textHoldsPrice(`${line} ${lines[index + 1] ?? ''}`, price)
  );

const passageFor = (text: string, prices: number[]): string => {
  const lines = text.split('\n');
  const windows = prices
    .map((price) => lineHoldingPrice(lines, price))
    .filter((index, at, all) => index >= 0 && all.indexOf(index) === at)
    .slice(0, PRICE_WINDOWS_MAX)
    .map((index) =>
      lines
        .slice(
          Math.max(0, index - PRICE_WINDOW_LINES),
          index + PRICE_WINDOW_LINES + 1
        )
        .join(' · ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, PRICE_WINDOW_MAX_CHARS)
    );
  return windows.length > 0
    ? windows.join(' … ').slice(0, CITED_PASSAGE_MAX_CHARS)
    : text.slice(0, PASSAGE_MAX_CHARS);
};

export const sourcesFromPages = (
  pages: AgentPage[],
  answer = ''
): WebSourceDocument[] => {
  const answerPrices = pricesIn(answer);
  const latestFirst = [...pages].reverse();
  const seen = new Set<string>();
  return latestFirst
    .filter((page) => {
      if (seen.has(page.url)) return false;
      seen.add(page.url);
      return true;
    })
    .slice(0, AGENT_SOURCES_MAX)
    .map((page, index) => ({
      kind: 'web',
      name: page.title || page.url,
      url: page.url,
      passage: passageFor(page.text, answerPrices),
      read: true,
      used: true,
      ordinal: index + 1,
    }));
};

const BLOCK_HEAD = /^\s*---\s*Source \d+:.*?---\s*/;
const BLOCK_TAIL = /\s*---\s*End of Source \d+\s*---\s*$/;

export const resultsFromWebContext = (
  context: string[],
  sources: SourceDocument[]
): WebSearchResult[] =>
  sources
    .map((source, index) => ({
      title: source.name,
      url: source.url ?? '',
      snippet: '',
      content: (context[index] ?? '')
        .replace(BLOCK_HEAD, '')
        .replace(BLOCK_TAIL, '')
        .trim(),
    }))
    .filter((result) => !!result.url);

const ALREADY_CITED = /\[\d{1,3}\]\s*$/;
const TABLE_ROW = /^\s*\|/;

const sourceHoldingPriceOf = (
  line: string,
  sources: SourceDocument[]
): SourceDocument | undefined => {
  const prices = pricesIn(line);
  if (prices.length === 0) return undefined;
  return sources.find((source) =>
    prices.some((price) => textHoldsPrice(source.passage ?? '', price))
  );
};

export const citePricesBySource = (
  answer: string,
  sources: SourceDocument[]
): string =>
  sources.length === 0
    ? answer
    : answer
        .split('\n')
        .map((line) => {
          if (TABLE_ROW.test(line) || ALREADY_CITED.test(line)) return line;
          const source = sourceHoldingPriceOf(line, sources);
          return source?.ordinal !== undefined
            ? `${line.trimEnd()} [${source.ordinal}]`
            : line;
        })
        .join('\n');
