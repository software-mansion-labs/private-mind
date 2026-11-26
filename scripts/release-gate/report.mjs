import fs from 'node:fs';

const REPORTED_APART = new Set(['hi', 'ur']);
const QUALITY_DROP_PP = 3;
const SPEED_DROP = 0.15;

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    return [key, rest.join('=')];
  })
);

const load = (file) =>
  file ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
const current = load(args.current);
const baseline = load(args.baseline);
if (!current || !args.out) {
  console.error(
    'usage: node report.mjs --current=judged.json [--baseline=judged.json] --out=report.md'
  );
  process.exit(2);
}

const deviceKey = (run) =>
  `${run.device?.name ?? '?'} · ${run.device?.ramGB ?? '?'} GB (${run.device?.platform ?? '?'}${run.simulator ? ', simulator' : ''})`;
const pct = (passed, total) => (total ? (100 * passed) / total : null);
const fmtPct = (value) => (value === null ? '–' : `${value.toFixed(1)}%`);
const fmtDelta = (value) =>
  value === null ? '' : ` (${value >= 0 ? '+' : ''}${value.toFixed(1)})`;
const median = (values) => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const turnKey = (model, turn) => `${model.name}|${turn.scenario}|${turn.index}`;

const turnKeysByDevice = (runs) => {
  const byDevice = new Map();
  for (const run of runs) {
    const keys = byDevice.get(deviceKey(run)) ?? new Set();
    for (const model of run.models) {
      for (const turn of model.turns) keys.add(turnKey(model, turn));
    }
    byDevice.set(deviceKey(run), keys);
  }
  return byDevice;
};

const quality = (runs, keep = () => true) => {
  const byDevice = new Map();
  for (const run of runs) {
    const key = deviceKey(run);
    const entry = byDevice.get(key) ?? {
      main: { turns: 0, first: 0, after: 0 },
      apart: { turns: 0, first: 0, after: 0 },
      seeds: new Set(),
    };
    entry.seeds.add(run.seed);
    for (const model of run.models) {
      for (const turn of model.turns) {
        if (!keep(key, turnKey(model, turn))) continue;
        const bucket = REPORTED_APART.has(turn.language)
          ? entry.apart
          : entry.main;
        bucket.turns += 1;
        if (turn.first !== 'fail') bucket.first += 1;
        if (turn.after !== 'fail') bucket.after += 1;
      }
    }
    byDevice.set(key, entry);
  }
  return byDevice;
};

const speed = (runs) => {
  const byModel = new Map();
  for (const run of runs) {
    for (const model of run.models) {
      const key = `${model.name} · ${deviceKey(run)}`;
      const entry = byModel.get(key) ?? {
        chat: [],
        test: [],
        load: [],
        memory: [],
      };
      entry.chat.push(model.chatTokPerS);
      entry.test.push(model.testTokPerS);
      entry.load.push(model.loadMs);
      entry.memory.push(model.peakMemoryBytes);
      byModel.set(key, entry);
    }
  }
  return new Map(
    [...byModel].map(([key, e]) => [
      key,
      {
        chat: median(e.chat),
        test: median(e.test),
        load: median(e.load),
        memory: median(e.memory),
      },
    ])
  );
};

const nowKeys = turnKeysByDevice(current.runs);
const baseKeys = turnKeysByDevice(baseline?.runs ?? []);
const inBoth = (device, key) =>
  !baseline ||
  ((nowKeys.get(device)?.has(key) ?? false) &&
    (baseKeys.get(device)?.has(key) ?? false));
const onlyNow = (device, key) =>
  !!baseline && !(baseKeys.get(device)?.has(key) ?? false);
const nowQuality = quality(current.runs, inBoth);
const baseQuality = baseline ? quality(baseline.runs, inBoth) : new Map();
const newQuality = quality(current.runs, onlyNow);
const nowSpeed = speed(current.runs);
const baseSpeed = baseline ? speed(baseline.runs) : new Map();

const loadedBefore = new Set(
  (baseline?.runs ?? []).flatMap((run) =>
    run.models
      .filter((model) => !model.loadError)
      .map((model) => `${model.name} · ${deviceKey(run)}`)
  )
);
const problems = [];
const lines = [];
const first = current.runs[0] ?? {};
lines.push(
  `# Release gate · Private Mind ${first.appVersion ?? '?'} (${first.build ?? '?'})`
);
lines.push('');
lines.push(
  `${current.runs.length} runs · seeds ${[...new Set(current.runs.map((r) => r.seed))].join(', ')} · ${new Date().toISOString().slice(0, 10)}`
);
if (baseline) {
  const b = baseline.runs[0] ?? {};
  lines.push(`Compared with ${b.appVersion ?? '?'} (${b.build ?? '?'}).`);
}
lines.push('');
lines.push('## Quality');
lines.push('');
lines.push(
  baseline
    ? 'Share of turns that pass, over the turns both builds ran and judged with the same checks; Hindi and Urdu reported apart.'
    : 'Share of turns that pass, Hindi and Urdu reported apart.'
);
lines.push('');
lines.push(
  '| Device | Seeds | First try | After retry | Hindi + Urdu, after retry |'
);
lines.push('|---|---|---|---|---|');
for (const [device, q] of nowQuality) {
  const base = baseQuality.get(device);
  const first = pct(q.main.first, q.main.turns);
  const after = pct(q.main.after, q.main.turns);
  const apart = pct(q.apart.after, q.apart.turns);
  const baseAfter = base ? pct(base.main.after, base.main.turns) : null;
  const delta = base ? after - baseAfter : null;
  if (delta !== null && delta < -QUALITY_DROP_PP) {
    problems.push(
      `${device}: pass rate after retry fell ${(-delta).toFixed(1)} points`
    );
  }
  lines.push(
    `| ${device} | ${[...q.seeds].join(', ')} | ${fmtPct(first)}${base ? fmtDelta(first - pct(base.main.first, base.main.turns)) : ''} | ${fmtPct(after)}${fmtDelta(delta)} | ${fmtPct(apart)} |`
  );
}
const newTurnLines = [...newQuality]
  .filter(([, q]) => q.main.turns + q.apart.turns > 0)
  .map(
    ([device, q]) =>
      `| ${device} | ${q.main.turns + q.apart.turns} | ${fmtPct(pct(q.main.first, q.main.turns))} | ${fmtPct(pct(q.main.after, q.main.turns))} |`
  );
if (newTurnLines.length) {
  lines.push('');
  lines.push(
    'Turns the baseline did not run (new scenarios), not part of the verdict:'
  );
  lines.push('');
  lines.push('| Device | Turns | First try | After retry |');
  lines.push('|---|---|---|---|');
  lines.push(...newTurnLines);
}
lines.push('');
lines.push('## Speed');
lines.push('');
lines.push(
  'Medians across seeds. Chat tok/s is measured inside the scripted chat. Simulator speeds depend on what else the Mac runs, so they do not count towards the verdict.'
);
lines.push('');
lines.push('| Model · device | Chat tok/s | Test tok/s | Load | Peak memory |');
lines.push('|---|---|---|---|---|');
for (const [key, s] of nowSpeed) {
  const base = baseSpeed.get(key);
  const change = base && base.chat && s.chat ? s.chat / base.chat - 1 : null;
  if (change !== null && change < -SPEED_DROP && !key.includes('simulator')) {
    problems.push(`${key}: chat speed fell ${(-change * 100).toFixed(0)}%`);
  }
  const mem = s.memory ? `${(s.memory / 2 ** 30).toFixed(2)} GB` : '–';
  lines.push(
    `| ${key} | ${s.chat?.toFixed(1) ?? '–'}${change === null ? '' : ` (${change >= 0 ? '+' : ''}${(change * 100).toFixed(0)}%)`} | ${s.test?.toFixed(1) ?? '–'} | ${s.load ? `${(s.load / 1000).toFixed(1)} s${base?.load ? ` (${s.load >= base.load ? '+' : ''}${((s.load - base.load) / 1000).toFixed(1)} s)` : ''}` : '–'} | ${mem} |`
  );
}
lines.push('');
lines.push('## Failures on the first try');
lines.push('');
const failures = [];
for (const run of current.runs) {
  for (const model of run.models) {
    if (model.loadError) {
      failures.push(
        `- ${deviceKey(run)} · seed ${run.seed} · ${model.name}: did not load (${model.loadError})`
      );
      if (loadedBefore.has(`${model.name} · ${deviceKey(run)}`)) {
        problems.push(`${model.name} on ${deviceKey(run)} no longer loads`);
      }
    }
    for (const turn of model.turns) {
      if (turn.first !== 'fail') continue;
      failures.push(
        `- ${deviceKey(run)} · seed ${run.seed} · ${model.name} · turn ${turn.index + 1} (${turn.language}): ${turn.checks.join(', ')}${turn.after === 'fail' ? '' : ' — passed on retry'}`
      );
    }
  }
}
lines.push(...(failures.length ? failures : ['None.']));
lines.push('');
lines.push('## Verdict');
lines.push('');
if (!baseline) lines.push('No baseline given: thresholds were not checked.');
lines.push(problems.length ? '**FAIL**' : '**PASS**');
for (const problem of [...new Set(problems)]) lines.push(`- ${problem}`);
lines.push('');

fs.writeFileSync(args.out, lines.join('\n'));
console.log(problems.length ? 'FAIL' : 'PASS');
process.exit(problems.length ? 1 : 0);
