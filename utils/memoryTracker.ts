import {
  getMemoryFootprintBytes,
  isMemoryMetricAvailable,
  memorySampleIntervalMs,
} from '../modules/memory-probe';

export const createMemoryTracker = (
  onUpdate: (footprintBytes: number) => void
) => {
  if (!isMemoryMetricAvailable()) {
    return { start: () => {}, stop: () => {} };
  }

  let trackerId: ReturnType<typeof setInterval> | undefined;

  const sample = () => {
    const footprint = getMemoryFootprintBytes();
    if (footprint !== null) onUpdate(footprint);
  };

  return {
    start: () => {
      sample();
      trackerId = setInterval(sample, memorySampleIntervalMs());
    },
    stop: () => {
      if (trackerId === undefined) return;
      clearInterval(trackerId);
      trackerId = undefined;
      sample();
    },
  };
};
