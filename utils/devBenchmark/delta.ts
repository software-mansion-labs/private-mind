export const formatDelta = (delta: number | null | undefined): string => {
  if (delta === null || delta === undefined) return '';
  if (delta === 0) return '±0';
  return delta > 0 ? `+${delta}` : `${delta}`;
};
