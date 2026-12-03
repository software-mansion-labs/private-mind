import { useSQLiteContext } from 'expo-sqlite';
import { useVectorStore } from '../../context/VectorStoreContext';
import { useStableCallback } from '../../hooks/useStableCallback';
import type { Model } from '../../database/modelRepository';
import { useEmbeddingModelStore } from '../../store/embeddingModelStore';
import { useLLMStore } from '../../store/llmStore';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import { runDevBenchmark } from '../../utils/devBenchmark/runner';
import type { BenchmarkMode, WebSource } from '../../utils/devBenchmark/types';

interface StartOptions {
  mode: BenchmarkMode;
  quickModel?: Model;
  seed?: number;
  first?: string;
  webSource?: WebSource;
}

export const useBenchmarkControls = () => {
  const db = useSQLiteContext();
  const { vectorStore, embeddings } = useVectorStore();
  const status = useDevBenchmarkStore((state) => state.status);
  const resumable = useDevBenchmarkStore((state) => state.resumable);
  const isBusy = status === 'running' || status === 'stopping';

  const loadEmbeddingModelOnce = (load: () => Promise<unknown>) =>
    useLLMStore.getState().runWithModelOffloaded(
      async () => {
        try {
          await load();
        } finally {
          await embeddings?.unload();
        }
      },
      { restore: false }
    );

  const prepareEmbeddingModel = useStableCallback(
    async (): Promise<boolean> =>
      !!vectorStore &&
      useEmbeddingModelStore
        .getState()
        .ensureReady(vectorStore, loadEmbeddingModelOnce)
  );

  const startRun = ({
    mode,
    quickModel,
    seed,
    first,
    webSource,
  }: StartOptions) =>
    runDevBenchmark({
      db,
      mode,
      quickModel: mode === 'quick' ? quickModel : undefined,
      prepareEmbeddingModel,
      vectorStore,
      embeddings,
      seed,
      first,
      webSource,
    });

  const resumeRun = () => {
    if (!resumable) return;
    runDevBenchmark({
      db,
      mode: resumable.run.mode,
      resume: resumable,
      prepareEmbeddingModel,
      vectorStore,
      embeddings,
    });
  };

  return {
    isBusy,
    ready: !!vectorStore,
    resumable,
    startRun,
    resumeRun,
  };
};
