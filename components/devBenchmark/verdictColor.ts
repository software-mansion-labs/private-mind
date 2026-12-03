import type { Theme } from '../../styles/colors';
import type { Verdict } from '../../utils/devBenchmark/types';

const PASSING_SCORE = 80;
const WARNING_SCORE = 60;

export const verdictColor = (theme: Theme, verdict: Verdict): string => {
  switch (verdict) {
    case 'pass':
      return theme.text.success;
    case 'warn':
      return theme.text.warning;
    case 'fail':
      return theme.text.error;
  }
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  pass: 'Green',
  warn: 'Yellow',
  fail: 'Red',
};

export const scoreVerdict = (total: number): Verdict => {
  if (total >= PASSING_SCORE) return 'pass';
  if (total >= WARNING_SCORE) return 'warn';
  return 'fail';
};

export const scoreColor = (theme: Theme, total: number): string =>
  verdictColor(theme, scoreVerdict(total));
