import { isSuiteOnlyMode } from '../../utils/devBenchmark/modePlan';
import { useMemo } from 'react';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import {
  categoryScores,
  standardCategoryScores,
} from '../../utils/devBenchmark/categories';
import {
  comparisonWithHistory,
  isCompleteRun,
  previousFinishedRun,
} from '../../utils/devBenchmark/history';
import { modelEntries } from '../../utils/devBenchmark/leaderboard';
import { problemItems } from '../../utils/devBenchmark/problems';
import { recordFor } from '../../utils/devBenchmark/records';
import { gateScore } from '../../utils/devBenchmark/score';
import {
  standardScore,
  suiteAccuracies,
} from '../../utils/devBenchmark/standard/results';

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
    const isStandard = isSuiteOnlyMode(run.mode);
    const suites = suiteAccuracies(run);
    const loaded = {
      score: isStandard ? null : (run.score ?? gateScore(run)),
      standard:
        suites.length > 0 ? { score: standardScore(run), suites } : null,
      categories: isStandard
        ? standardCategoryScores(run)
        : categoryScores(run),
      comparison: comparisonWithHistory(run, history),
      comparisonPending:
        !isCompleteRun(run) && !!previousFinishedRun(run, history),
      reference: isStandard ? null : recordFor(records, run),
      problems: problemItems(run, regressions),
      entries: modelEntries(run),
    };
    return { status, run, regressions, recordBreaks, records, loaded };
  }, [status, run, history, records, regressions, recordBreaks]);
};

export type BenchmarkData = ReturnType<typeof useBenchmarkData>;
