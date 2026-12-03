import type { Theme } from '../../styles/colors';
import { scaleBand, type ScaleBand } from '../../utils/devBenchmark/scale';
import type { Verdict } from '../../utils/devBenchmark/types';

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

const BAND_VERDICTS: Record<ScaleBand, Verdict> = {
  good: 'pass',
  ok: 'warn',
  poor: 'fail',
};

export const scoreVerdict = (percent: number): Verdict =>
  BAND_VERDICTS[scaleBand(percent)];

export const scoreColor = (theme: Theme, percent: number): string =>
  verdictColor(theme, scoreVerdict(percent));

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const HEX_RADIX = 16;

export const withAlpha = (color: string, alpha: number): string => {
  const match = HEX_COLOR.exec(color);
  if (!match) return color;
  const [red, green, blue] = match
    .slice(1)
    .map((part) => parseInt(part, HEX_RADIX));
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};
