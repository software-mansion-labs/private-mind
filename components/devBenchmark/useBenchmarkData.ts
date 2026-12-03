import { useMemo } from 'react';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import { categoryScores } from '../../utils/devBenchmark/categories';
import {
  comparisonWithHistory,
  isCompleteRun,
  previousFinishedRun,
} from '../../utils/devBenchmark/history';
import { modelEntries } from '../../utils/devBenchmark/leaderboard';
import { problemItems } from '../../utils/devBenchmark/problems';
import { recordFor } from '../../utils/devBenchmark/records';
import { gateScore } from '../../utils/devBenchmark/score';

export const useBenchmarkData = () => {
  const status = useDevBenchmarkStore((state) => state.status);
  const run = useDevBenchmarkStore((state) => state.run);
  const history = useDevBenchmarkStore((state) => state.history);
  const records = useDevBenchmarkStore((state) => state.records);
  const regressions = useDevBenchmarkStore((state) => state.regressions);
  const recordBreaks = useDevBenchmarkStore((state) => state.recordBreaks);

  return useMemo(() => {
    if (!run) {
      return { status, run, regressions, recordBreaks, records, loaded: null };
    }
    const loaded = {
      score: run.score ?? gateScore(run),
      categories: categoryScores(run),
      comparison: comparisonWithHistory(run, history),
      comparisonPending:
        !isCompleteRun(run) && !!previousFinishedRun(run, history),
      reference: recordFor(records, run),
      problems: problemItems(run, regressions),
      entries: modelEntries(run),
    };
    return { status, run, regressions, recordBreaks, records, loaded };
  }, [status, run, history, records, regressions, recordBreaks]);
};

export type BenchmarkData = ReturnType<typeof useBenchmarkData>;
