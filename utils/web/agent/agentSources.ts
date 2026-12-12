import type { SourceDocument } from '../../../database/chatRepository';
import type { WebSearchResult, WebSourceDocument } from '../types';
import type { AgentPage } from './agentPage';

export const AGENT_SOURCES_MAX = 6;
const PASSAGE_MAX_CHARS = 300;

export const sourcesFromPages = (pages: AgentPage[]): WebSourceDocument[] => {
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
      passage: page.text.slice(0, PASSAGE_MAX_CHARS),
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
