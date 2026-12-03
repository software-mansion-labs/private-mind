import { deviceKey } from './known.mjs';

export const RTF_WORSE = 0.15;

const median = (values) => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export const summarizeReverb = (runs) => {
  const byDevice = new Map();
  for (const run of runs) {
    if (!run.reverb) continue;
    const key = deviceKey(run);
    const entry = byDevice.get(key) ?? {
      simulator: !!run.simulator,
      chatModel: run.reverb.chatModel ?? null,
      reverbs: [],
    };
    entry.reverbs.push(run.reverb);
    byDevice.set(key, entry);
  }
  return new Map(
    [...byDevice].map(([key, entry]) => {
      const ok = entry.reverbs.filter((r) => r.status === 'ok');
      const errors = entry.reverbs.filter((r) => r.status === 'error');
      const skipped = entry.reverbs.filter((r) => r.status === 'skipped');
      return [
        key,
        {
          simulator: entry.simulator,
          chatModel: entry.chatModel,
          runs: entry.reverbs.length,
          loaded: ok.length,
          errors: errors.map((r) => r.error ?? 'failed'),
          skipped: skipped.map((r) => r.skipped ?? 'skipped'),
          loadMs: median(ok.map((r) => r.modelLoadMs)),
          firstAudioMs: median(ok.map((r) => r.medianTimeToFirstAudioMs)),
          rtf: median(ok.map((r) => r.medianRealTimeFactor)),
          peakMemoryBytes: median(ok.map((r) => r.peakMemoryBytes)),
        },
      ];
    })
  );
};

export const reverbVerdict = (now, baseline) => {
  const problems = [];
  for (const [key, current] of now) {
    for (const error of current.errors) {
      const before = baseline.get(key);
      if (before && before.loaded > 0) {
        problems.push(
          `${key}: Reverb loaded on the baseline but now fails (${error})`
        );
      }
    }
  }
  const changes = new Map();
  for (const [key, current] of now) {
    const before = baseline.get(key);
    const change =
      before?.rtf && current.rtf ? current.rtf / before.rtf - 1 : null;
    changes.set(key, change);
    if (change !== null && change > RTF_WORSE && !current.simulator) {
      problems.push(
        `${key}: Reverb real-time factor got ${(change * 100).toFixed(0)}% worse`
      );
    }
  }
  return { problems: [...new Set(problems)], changes };
};

const fmt = (value, digits, unit = '') =>
  value === null || value === undefined
    ? '–'
    : `${value.toFixed(digits)}${unit}`;

const withDelta = (value, base, digits, unit, scale = 1) => {
  if (value === null || value === undefined) return '–';
  const shown = fmt(value / scale, digits, unit);
  if (base === null || base === undefined) return shown;
  const delta = (value - base) / scale;
  return `${shown} (${delta >= 0 ? '+' : ''}${delta.toFixed(digits)}${unit})`;
};

export const reverbLines = (now, baseline, changes) => {
  const lines = ['## Read aloud (Reverb)', ''];
  if (now.size === 0) {
    lines.push('No Reverb phase in these reports.', '');
    return lines;
  }
  lines.push(
    'Median over seeds, synthesized without playback at default quality and 1.0× speed while the chat model stays loaded. RTF is synthesis time over audio time; below 1 is faster than real time. A baseline missing or without Reverb is informational. Simulator speeds do not count towards the verdict.'
  );
  lines.push('');
  lines.push(
    '| Device | Chat model loaded | Load | First audio | RTF | Peak memory | Status |'
  );
  lines.push('|---|---|---|---|---|---|---|');
  for (const [key, s] of now) {
    const base = baseline.get(key);
    const change = changes.get(key);
    const rtf =
      s.rtf === null
        ? '–'
        : `${s.rtf.toFixed(2)}${change === null || change === undefined ? '' : ` (${change >= 0 ? '+' : ''}${(change * 100).toFixed(0)}%)`}`;
    const status = s.errors.length
      ? `failed: ${s.errors[0]}`
      : s.loaded > 0
        ? base
          ? 'ok'
          : 'ok, no baseline'
        : `skipped: ${s.skipped[0] ?? '–'}`;
    lines.push(
      `| ${key} | ${s.chatModel ?? '–'} | ${withDelta(s.loadMs, base?.loadMs, 1, ' s', 1000)} | ${withDelta(s.firstAudioMs, base?.firstAudioMs, 1, ' s', 1000)} | ${rtf} | ${s.peakMemoryBytes ? `${(s.peakMemoryBytes / 2 ** 30).toFixed(2)} GB` : '–'} | ${status} |`
    );
  }
  lines.push('');
  return lines;
};
