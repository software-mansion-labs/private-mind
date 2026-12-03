import type { DevBenchmarkStatus } from '../../store/devBenchmarkStore';
import { runProgress } from './progress';
import { runStatusOf, type SavedReport } from './report';
import type { BenchmarkRun } from './types';

export type RunPhase =
  'running' | 'stopping' | 'paused' | 'interrupted' | 'stopped' | 'finished';

const isResumable = (
  run: BenchmarkRun,
  resumable: SavedReport | null
): boolean => resumable?.run.startedAt === run.startedAt;

export const runPhase = (
  run: BenchmarkRun,
  status: DevBenchmarkStatus,
  resumable: SavedReport | null
): RunPhase => {
  if (status === 'stopping') return 'stopping';
  if (status === 'running') return 'running';
  const runStatus = runStatusOf(run);
  if (runStatus === 'finished') return 'finished';
  if (runStatus === 'interrupted') return 'interrupted';
  return isResumable(run, resumable) ? 'paused' : 'stopped';
};

export const canResume = (phase: RunPhase): boolean =>
  phase === 'paused' || phase === 'interrupted';

export const PHASE_LABELS: Record<RunPhase, string> = {
  running: 'Running',
  stopping: 'Pausing',
  paused: 'Paused',
  interrupted: 'Interrupted',
  stopped: 'Stopped',
  finished: 'Finished',
};

export const pausedAtText = (
  run: BenchmarkRun,
  queue: Array<{ modelId: number }>
): string => {
  if (queue.length === 0) {
    const done = run.models.filter((model) => !model.skippedReason).length;
    return `${done} models done`;
  }
  const progress = runProgress(run, queue, Date.now());
  return `at ${progress.turnsDone} of ${progress.turnsTotal} tests`;
};
