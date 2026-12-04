import type { OPSQLiteVectorStore } from '@react-native-rag/op-sqlite';
import type { Model } from '../../../database/modelRepository';
import type { Source } from '../../../database/sourcesRepository';
import { hybridRetrieve } from '../../../utils/hybridRetrieval';
import type { LFMEmbeddings } from '../../../utils/lfmEmbeddings';
import { wholeDocumentsWrittenInAnotherLanguage } from '../../../utils/messageSources';
import { isMemoryConstrained } from '../../../utils/modelCompatibility';

const DOCUMENT_TOOL_CHUNKS = 4;

export interface ChatDocumentSearch {
  sourceIds: number[];
  attachmentSourceIds: number[];
  vectorStore: OPSQLiteVectorStore;
  sources: Source[];
  embeddings: LFMEmbeddings | null;
  model: Model | null;
  question: string;
  sourceTokenBudget: number | undefined;
}

export const searchChatDocuments = async (
  query: string,
  {
    sourceIds,
    attachmentSourceIds,
    vectorStore,
    sources,
    embeddings,
    model,
    question,
    sourceTokenBudget,
  }: ChatDocumentSearch
): Promise<string> => {
  const embedder =
    embeddings && !isMemoryConstrained(model) ? embeddings : null;
  const retrieve = () =>
    hybridRetrieve({
      prompt: query,
      enabledSourceIds: sourceIds,
      vectorStore,
      sourceNamesById: new Map(
        sources.map((source) => [source.id, source.name])
      ),
      embeddings: embedder,
      attachmentSourceIds,
      maxRelevantChunks: DOCUMENT_TOOL_CHUNKS,
    });
  const retrieved = embedder
    ? await embedder.runWithLoadedModel(retrieve)
    : await retrieve();
  const chunks =
    retrieved.length > 0 || sourceTokenBudget === undefined
      ? retrieved
      : ((await wholeDocumentsWrittenInAnotherLanguage(
          question,
          sources.filter((source) => sourceIds.includes(source.id)),
          vectorStore,
          sourceTokenBudget
        )) ?? []);
  return chunks
    .filter((chunk) => chunk.document?.trim())
    .map((chunk) => `[${chunk.metadata?.name ?? 'Document'}] ${chunk.document}`)
    .join('\n\n');
};
