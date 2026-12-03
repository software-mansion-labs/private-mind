export const GOOD_PERCENT = 90;
export const OK_PERCENT = 75;

export type ScaleBand = 'good' | 'ok' | 'poor';

export const scaleBand = (percent: number): ScaleBand => {
  if (percent >= GOOD_PERCENT) return 'good';
  if (percent >= OK_PERCENT) return 'ok';
  return 'poor';
};
