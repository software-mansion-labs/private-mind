const Z_95 = 1.96;
const PERCENT = 100;
const DEFAULT_RESAMPLES = 10000;
const CONFIDENCE_TAIL = 0.025;

export const wilson = (correct, total) => {
  if (total <= 0) return null;
  const share = correct / total;
  const zz = Z_95 * Z_95;
  const centre = (share + zz / (2 * total)) / (1 + zz / total);
  const spread =
    (Z_95 *
      Math.sqrt((share * (1 - share)) / total + zz / (4 * total * total))) /
    (1 + zz / total);
  return {
    low: PERCENT * Math.max(0, centre - spread),
    high: PERCENT * Math.min(1, centre + spread),
  };
};

const logChoose = (n, k) => {
  let sum = 0;
  for (let at = 1; at <= k; at++) sum += Math.log((n - k + at) / at);
  return sum;
};

export const mcnemarExact = (onlyFirst, onlySecond) => {
  const discordant = onlyFirst + onlySecond;
  if (discordant === 0) return 1;
  const smaller = Math.min(onlyFirst, onlySecond);
  let tail = 0;
  for (let k = 0; k <= smaller; k++) {
    tail += Math.exp(logChoose(discordant, k) - discordant * Math.LN2);
  }
  return Math.min(1, 2 * tail);
};

export const pairedOutcomes = (first, second) => {
  let onlyFirst = 0;
  let onlySecond = 0;
  for (const [id, firstCorrect] of first) {
    if (!second.has(id)) continue;
    const secondCorrect = second.get(id);
    if (firstCorrect && !secondCorrect) onlyFirst += 1;
    if (!firstCorrect && secondCorrect) onlySecond += 1;
  }
  return { onlyFirst, onlySecond };
};

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const pairedBootstrap = (
  first,
  second,
  { resamples = DEFAULT_RESAMPLES, seed = 1016 } = {}
) => {
  const shared = [...first.keys()].filter((id) => second.has(id));
  if (shared.length === 0) return null;
  const differences = shared.map(
    (id) => Number(second.get(id)) - Number(first.get(id))
  );
  const random = mulberry32(seed);
  const means = [];
  for (let round = 0; round < resamples; round++) {
    let sum = 0;
    for (let at = 0; at < differences.length; at++) {
      sum += differences[Math.floor(random() * differences.length)];
    }
    means.push(sum / differences.length);
  }
  means.sort((a, b) => a - b);
  const mean =
    differences.reduce((sum, value) => sum + value, 0) / differences.length;
  return {
    items: shared.length,
    meanDifference: PERCENT * mean,
    low: PERCENT * means[Math.floor(CONFIDENCE_TAIL * resamples)],
    high: PERCENT * means[Math.ceil((1 - CONFIDENCE_TAIL) * resamples) - 1],
  };
};

export const compareBuilds = (first, second) => ({
  ...pairedOutcomes(first, second),
  pValue: (() => {
    const { onlyFirst, onlySecond } = pairedOutcomes(first, second);
    return mcnemarExact(onlyFirst, onlySecond);
  })(),
  bootstrap: pairedBootstrap(first, second),
});
