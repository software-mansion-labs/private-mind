import fs from 'node:fs';
import {
  KNOWN_FAILURES_FILE,
  classify,
  deviceKey,
  loadKnownFailures,
  modelKeyOf,
  turnKeyOf,
} from './known.mjs';
import { reverbLines, reverbVerdict, summarizeReverb } from './reverb.mjs';

const REPORTED_APART = new Set(['hi', 'ur']);
const SPEED_DROP = 0.15;
const SIMULATOR_SCORE_LABEL = 'simulator (speed not comparable)';
const SCORE_PARTS = ['total', 'quality', 'performance', 'stability'];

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
    'usage: node report.mjs --current=judged.json [--baseline=judged.json] [--known=known-failures.json] --out=report.md'
  );
  process.exit(2);
}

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

const CONTEXT_SCENARIOS = [
  'web-topic-switch',
  'web-topic-switch-answered',
  'web-topic-switch-de',
  'document-qa',
];
const TEMPERATURE_SCENARIOS = [...CONTEXT_SCENARIOS, 'base-chat'];
const VARIANT_ORDER = [
  'ctx:low',
  'ctx:auto',
  'ctx:high',
  'ctx:max',
  'temp:low',
  'temp:prod',
  'temp:high',
];
const BASE_VARIANTS = {
  'ctx:auto': CONTEXT_SCENARIOS,
  'temp:prod': TEMPERATURE_SCENARIOS,
};

const wideVariants = (runs) => {
  const byDevice = new Map();
  for (const run of runs) {
    const key = deviceKey(run);
    const entry = byDevice.get(key) ?? new Map();
    for (const model of run.models) {
      if (!(model.variantTurns ?? []).length) continue;
      const ids = new Set(model.variantTurns.map((turn) => turn.variant));
      for (const [base, scenarios] of Object.entries(BASE_VARIANTS)) {
        if ([...ids].some((id) => id.startsWith(base.split(':')[0] + ':'))) {
          ids.add(base);
        }
      }
      for (const id of ids) {
        const turns = BASE_VARIANTS[id]
          ? model.turns.filter((turn) =>
              BASE_VARIANTS[id].includes(turn.scenario)
            )
          : model.variantTurns.filter((turn) => turn.variant === id);
        const bucket = entry.get(id) ?? {
          turns: 0,
          passed: 0,
          ttft: [],
          memory: [],
        };
        bucket.turns += turns.length;
        bucket.passed += turns.filter((turn) => turn.after !== 'fail').length;
        bucket.ttft.push(...turns.map((turn) => turn.ttftMs));
        bucket.memory.push(
          BASE_VARIANTS[id]
            ? model.peakMemoryBytes
            : model.variantPeakMemory?.[id]
        );
        entry.set(id, bucket);
      }
    }
    if (entry.size) byDevice.set(key, entry);
  }
  return byDevice;
};

const standardByDevice = (runs) => {
  const byDevice = new Map();
  for (const run of runs) {
    const key = deviceKey(run);
    const entry = byDevice.get(key) ?? { suites: [], models: new Map() };
    for (const suite of run.standardSuites ?? []) {
      if (!entry.suites.some((known) => known.id === suite.id)) {
        entry.suites.push(suite);
      }
    }
    for (const model of run.models) {
      const turns = model.standardTurns ?? [];
      if (!turns.length) continue;
      const suites = entry.models.get(model.name) ?? new Map();
      for (const turn of turns) {
        const tally = suites.get(turn.suite) ?? {
          correct: 0,
          judged: 0,
          skipped: 0,
        };
        if (turn.skipped) tally.skipped += 1;
        else {
          tally.judged += 1;
          if (turn.after !== 'fail') tally.correct += 1;
        }
        suites.set(turn.suite, tally);
      }
      entry.models.set(model.name, suites);
    }
    if (entry.models.size) byDevice.set(key, entry);
  }
  return byDevice;
};

const standardAccuracy = (tally) =>
  tally && tally.judged ? (100 * tally.correct) / tally.judged : null;

const standardScoreOf = (suites) => {
  const values = [...suites.values()]
    .map(standardAccuracy)
    .filter((value) => value !== null);
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;
};

const standardCell = (tally, before) => {
  const accuracy = standardAccuracy(tally);
  if (accuracy === null)
    return tally?.skipped ? `skipped ${tally.skipped}` : '–';
  const beforeAccuracy = standardAccuracy(before);
  const skipped = tally.skipped ? `, ${tally.skipped} skipped` : '';
  return `${fmtPct(accuracy)}${beforeAccuracy === null ? '' : fmtDelta(accuracy - beforeAccuracy)} (${tally.correct}/${tally.judged}${skipped})`;
};

const standardLines = (runs, baselineRuns) => {
  const now = standardByDevice(runs);
  if (!now.size) return [];
  const before = standardByDevice(baselineRuns);
  const lines = [
    '## Standard suites',
    '',
    'Informational, never part of the verdict or the PM Gate Score: small fixed subsets of public benchmarks (GSM8K, MMLU, ARC-Challenge, HellaSwag, TruthfulQA MC1, IFEval, MGSM, BBH) and a needle-in-a-haystack test, one answer per item with no retry. Accuracy per suite and model, pooled over seeds; Standard score is the mean of the suite accuracies. The last row of each table is the accuracy of random guessing on the multiple choice suites.',
    '',
  ];
  for (const [device, entry] of now) {
    const suites = entry.suites;
    lines.push(`### ${device}`, '');
    lines.push(
      `| Model | ${suites.map((suite) => suite.title).join(' | ')} | Standard score |`
    );
    lines.push(`|---|${suites.map(() => '---').join('|')}|---|`);
    for (const [model, tallies] of entry.models) {
      const prior = before.get(device)?.models.get(model);
      const score = standardScoreOf(tallies);
      const priorScore = prior ? standardScoreOf(prior) : null;
      lines.push(
        `| ${model} | ${suites.map((suite) => standardCell(tallies.get(suite.id), prior?.get(suite.id))).join(' | ')} | ${score === null ? '–' : `${fmtPct(score)}${priorScore === null ? '' : fmtDelta(score - priorScore)}`} |`
      );
    }
    lines.push(
      `| Random guess | ${suites.map((suite) => (suite.chance > 0 ? fmtPct(100 * suite.chance) : '–')).join(' | ')} | |`
    );
    lines.push('');
  }
  return lines;
};

const turnKey = (model, turn) => `${modelKeyOf(model)}|${turnKeyOf(turn)}`;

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
      const key = `${modelKeyOf(model)} · ${deviceKey(run)}`;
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

const meanRounded = (values) =>
  Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);

const scoresByDevice = (runs) => {
  const byDevice = new Map();
  for (const run of runs) {
    if (!run.score) continue;
    const key = deviceKey(run);
    const entry = byDevice.get(key) ?? {
      simulator: !!run.simulator,
      version: run.score.scoreVersion,
      scores: [],
    };
    entry.scores.push(run.score);
    byDevice.set(key, entry);
  }
  return new Map(
    [...byDevice].map(([key, entry]) => [
      key,
      {
        simulator: entry.simulator,
        version: entry.version,
        ...Object.fromEntries(
          SCORE_PARTS.map((part) => [
            part,
            meanRounded(entry.scores.map((score) => score[part])),
          ])
        ),
      },
    ])
  );
};

const sharedQuality = (runs, device, keys) => {
  let turns = 0;
  let passed = 0;
  for (const run of runs) {
    if (deviceKey(run) !== device) continue;
    for (const model of run.models) {
      for (const turn of model.turns) {
        if (!keys.has(turnKey(model, turn))) continue;
        turns += 1;
        if (turn.after !== 'fail') passed += 1;
      }
    }
  }
  return pct(passed, turns);
};

const sharedKeys = (device) => {
  const now = nowKeys.get(device) ?? new Set();
  const before = baseKeys.get(device) ?? new Set();
  return new Set([...now].filter((key) => before.has(key)));
};

const fmtSigned = (value) => `${value >= 0 ? '+' : ''}${value}`;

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
      .map((model) => `${modelKeyOf(model)} · ${deviceKey(run)}`)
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
lines.push('## PM Gate Score');
lines.push('');
const nowScores = scoresByDevice(current.runs);
const baseScores = scoresByDevice(baseline?.runs ?? []);
if (nowScores.size) {
  lines.push(
    'Quality 50%, performance 30%, stability 20%, each 0 to 100. Informational: the score does not change the verdict. Scores are comparable only within the same score version; a simulator score is not comparable for speed.'
  );
  lines.push('');
  lines.push(
    baseline
      ? '| Device | Score | Quality | Performance | Stability | Score vs baseline | Quality on shared turns |'
      : '| Device | Score | Quality | Performance | Stability |'
  );
  lines.push(
    baseline ? '|---|---|---|---|---|---|---|' : '|---|---|---|---|---|'
  );
  for (const [device, score] of nowScores) {
    const base = baseScores.get(device);
    const comparable = base && base.version === score.version;
    const label = score.simulator ? ` · ${SIMULATOR_SCORE_LABEL}` : '';
    const cells = [
      device,
      `${score.total}${label}`,
      score.quality,
      score.performance,
      score.stability,
    ];
    if (baseline) {
      const shared = sharedKeys(device);
      const nowShared = sharedQuality(current.runs, device, shared);
      const baseShared = sharedQuality(baseline.runs, device, shared);
      let versus = 'no baseline score';
      if (base && !comparable) versus = 'different score version';
      if (comparable) {
        versus = `${fmtSigned(score.total - base.total)} (was ${base.total})`;
      }
      cells.push(
        versus,
        nowShared === null
          ? '–'
          : `${fmtPct(nowShared)}${baseShared === null ? '' : fmtDelta(nowShared - baseShared)}`
      );
    }
    lines.push(`| ${cells.join(' | ')} |`);
  }
} else {
  lines.push('No score in these reports.');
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
  if (q.main.turns + q.apart.turns === 0) continue;
  const base = baseQuality.get(device);
  const first = pct(q.main.first, q.main.turns);
  const after = pct(q.main.after, q.main.turns);
  const apart = pct(q.apart.after, q.apart.turns);
  const baseAfter = base ? pct(base.main.after, base.main.turns) : null;
  const delta = base ? after - baseAfter : null;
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
const wide = wideVariants(current.runs);
if (wide.size) {
  lines.push('');
  lines.push('## Wide variants');
  lines.push('');
  lines.push(
    'Informational: the same scenarios under other context sizes and temperatures. Pass rate counts turns that pass after retry; TTFT and peak memory are medians across models. Does not change the verdict.'
  );
  lines.push('');
  lines.push('| Device | Variant | Pass | TTFT | Peak memory |');
  lines.push('|---|---|---|---|---|');
  for (const [device, variants] of wide) {
    for (const id of VARIANT_ORDER.filter((item) => variants.has(item))) {
      const v = variants.get(id);
      const ttft = median(v.ttft);
      const memory = median(v.memory.filter((value) => value > 0));
      lines.push(
        `| ${device} | ${id} | ${fmtPct(pct(v.passed, v.turns))} (${v.passed}/${v.turns}) | ${ttft === null ? '–' : `${Math.round(ttft)} ms`} | ${memory === null ? '–' : `${(memory / 2 ** 30).toFixed(2)} GB`} |`
      );
    }
  }
}
lines.push('');
lines.push(...standardLines(current.runs, baseline?.runs ?? []));
const reverbNow = summarizeReverb(current.runs);
const reverbBaseline = summarizeReverb(baseline?.runs ?? []);
const reverb = reverbVerdict(reverbNow, reverbBaseline);
lines.push(...reverbLines(reverbNow, reverbBaseline, reverb.changes));
problems.push(...reverb.problems);
const failures = [];
for (const run of current.runs) {
  for (const model of run.models) {
    if (!model.loadError) continue;
    failures.push(
      `- ${deviceKey(run)} · seed ${run.seed} · ${model.name}: did not load (${model.loadError})`
    );
    if (loadedBefore.has(`${modelKeyOf(model)} · ${deviceKey(run)}`)) {
      problems.push(`${model.name} on ${deviceKey(run)} no longer loads`);
    }
  }
}

const turnLine = (entry) =>
  `${entry.device} · seed ${[...entry.seeds].join(', ')} · ${entry.model} · ${entry.scenario} · turn ${entry.turn} (${entry.language})`;
const listByTurn = (entries) => {
  const grouped = new Map();
  for (const entry of entries) {
    const key = turnLine(entry);
    grouped.set(key, [...(grouped.get(key) ?? []), entry.check]);
  }
  return [...grouped].map(([key, checks]) => `- ${key}: ${checks.join(', ')}`);
};

if (baseline) {
  const known = loadKnownFailures(
    args.known || KNOWN_FAILURES_FILE,
    current.catalog
  );
  const result = classify({
    current: current.runs,
    baseline: baseline.runs,
    tags: known,
    catalog: current.catalog,
  });
  const devices = [...new Set(current.runs.map((run) => deviceKey(run)))];
  const count = (entries, device) =>
    entries.filter((entry) => entry.device === device).length;
  lines.push('## Against the baseline');
  lines.push('');
  lines.push(
    'Every check that failed on the baseline is tagged in known-failures.json. A failure that is not tagged is a regression and fails the gate.'
  );
  lines.push('');
  lines.push('| Device | Regressions | Fixed | Known | New |');
  lines.push('|---|---|---|---|---|');
  for (const device of devices) {
    lines.push(
      `| ${device} | ${count(result.regressions, device)} | ${count(result.fixed, device)} | ${count(result.known, device)} | ${count(result.new, device)} |`
    );
  }
  lines.push('');
  lines.push('## Regressions');
  lines.push('');
  lines.push(
    ...(result.regressions.length ? listByTurn(result.regressions) : ['None.'])
  );
  for (const device of new Set(result.regressions.map((e) => e.device))) {
    problems.push(
      `${device}: ${count(result.regressions, device)} regression(s)`
    );
  }
  lines.push('');
  lines.push('## Fixed');
  lines.push('');
  if (result.fixed.length) {
    lines.push(
      'Previously broken, now works: remove these tags from known-failures.json.'
    );
    lines.push('');
    lines.push(
      ...result.fixed.map(
        (e) =>
          `- ${e.device} · ${e.model} · ${e.scenario} · turn ${e.turn}: ${e.check} (known since ${e.since})`
      )
    );
  } else lines.push('None.');
  lines.push('');
  lines.push('## Known failures');
  lines.push('');
  if (result.known.length) {
    lines.push('Tagged and still failing; they do not fail the gate.');
    lines.push('');
    lines.push('| Device | Model | Scenario | Turn: checks |');
    lines.push('|---|---|---|---|');
    const grouped = new Map();
    for (const e of result.known) {
      const key = `${e.device}|${e.model}|${e.scenario}`;
      const turns = grouped.get(key) ?? new Map();
      turns.set(e.turn, [...(turns.get(e.turn) ?? []), e.check]);
      grouped.set(key, turns);
    }
    for (const [key, turns] of grouped) {
      const [device, model, scenario] = key.split('|');
      const cells = [...turns]
        .sort(([a], [b]) => a - b)
        .map(([turn, checks]) => `${turn}: ${checks.join(', ')}`)
        .join('; ');
      lines.push(`| ${device} | ${model} | ${scenario} | ${cells} |`);
    }
  } else lines.push('None.');
  lines.push('');
  lines.push('## New');
  lines.push('');
  lines.push(
    'Turns the baseline did not run that fail; not part of the verdict.'
  );
  lines.push('');
  lines.push(...(result.new.length ? listByTurn(result.new) : ['None.']));
  lines.push('');
  const standard = result.standard;
  const standardDevices = [
    ...new Set(
      [
        ...standard.regressions,
        ...standard.fixed,
        ...standard.known,
        ...standard.new,
      ].map((entry) => entry.device)
    ),
  ];
  if (standardDevices.length) {
    lines.push('## Standard suite changes');
    lines.push('');
    lines.push(
      'Informational: items of the standard suites tagged in known-failures.json (generated with --include-standard). Wrong answers are noisy, so they never fail the gate.'
    );
    lines.push('');
    lines.push('| Device | Worse | Fixed | Known | New |');
    lines.push('|---|---|---|---|---|');
    for (const device of standardDevices) {
      lines.push(
        `| ${device} | ${count(standard.regressions, device)} | ${count(standard.fixed, device)} | ${count(standard.known, device)} | ${count(standard.new, device)} |`
      );
    }
    lines.push('');
  }
} else {
  lines.push('## Failures');
  lines.push('');
  lines.push('No baseline given: failures are not classified.');
  lines.push('');
}
lines.push('## Models that did not load');
lines.push('');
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
