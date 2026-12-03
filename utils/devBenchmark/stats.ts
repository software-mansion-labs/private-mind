const Z_95 = 1.96;
const PERCENT = 100;

export interface Interval {
  low: number;
  high: number;
}

export const wilsonInterval = (
  correct: number,
  total: number
): Interval | null => {
  if (total <= 0) return null;
  const share = correct / total;
  const zSquared = Z_95 * Z_95;
  const centre = (share + zSquared / (2 * total)) / (1 + zSquared / total);
  const spread =
    (Z_95 *
      Math.sqrt(
        (share * (1 - share)) / total + zSquared / (4 * total * total)
      )) /
    (1 + zSquared / total);
  return {
    low: PERCENT * Math.max(0, centre - spread),
    high: PERCENT * Math.min(1, centre + spread),
  };
};

export const normalizedAccuracy = (
  accuracyPercent: number,
  chance: number
): number => {
  if (chance >= 1) return 0;
  const share = accuracyPercent / PERCENT;
  return Math.max(0, PERCENT * ((share - chance) / (1 - chance)));
};
