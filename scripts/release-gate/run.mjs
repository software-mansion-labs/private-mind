import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  RECORDS_FILE,
  loadRecords,
  migrateRecords,
  updateRecords,
} from './records.mjs';
import { rejudgeFiles } from './rejudge.mjs';
import {
  KNOWN_FAILURES_FILE,
  catalogOf,
  generateKnownFailures,
  judgeRuns,
  loadKnownFailures,
  migrateTags,
} from './known.mjs';

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../..'
);
const POLL_MS = Number(process.env.RELEASE_GATE_POLL_MS ?? 60_000);
const RUN_TIMEOUT_MS = 4 * 60 * 60_000;

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, ...rest] = arg.replace(/^--/, '').split('=');
    return [key, rest.length ? rest.join('=') : 'true'];
  })
);
const list = (value) => (value ? value.split(',').filter(Boolean) : []);

if (args.rejudge) {
  const files = process.argv
    .slice(2)
    .filter((arg) => !arg.startsWith('--'))
    .concat(args.rejudge === 'true' ? [] : [args.rejudge]);
  if (!files.length) {
    console.error(`usage: node scripts/release-gate/run.mjs --rejudge report.json [report.json ...] [--out=judged.json]
  re-judges stored reports with the current checks and prints the old and new
  quality side by side`);
    process.exit(2);
  }
  const { summary, output } = rejudgeFiles(
    files,
    args.out ? path.resolve(args.out) : undefined
  );
  console.log(summary);
  console.log(`\njudged runs written to ${output}`);
  process.exit(0);
}

if (args['migrate-keys']) {
  const catalog = catalogOf();
  const known = path.resolve(args.known ?? KNOWN_FAILURES_FILE);
  const records = path.resolve(args.records ?? RECORDS_FILE);
  const tags = migrateTags(JSON.parse(fs.readFileSync(known, 'utf8')), catalog);
  fs.writeFileSync(known, `${JSON.stringify(tags, null, 2)}\n`);
  const book = migrateRecords(loadRecords(records), catalog);
  fs.writeFileSync(records, `${JSON.stringify(book, null, 2)}\n`);
  console.log(
    `${tags.length} known failures and ${Object.keys(book.devices).length} device records keyed by turn id, catalog model id and device key`
  );
  process.exit(0);
}

if (args['tag-known-failures']) {
  if ((!args.baseline && !args['baseline-judged']) || !args.since) {
    console.error(`usage: node scripts/release-gate/run.mjs --tag-known-failures
  --baseline=runs.json --since=1.4.2 [--known=known-failures.json]
  [--migrate-keys [--known=...] [--records=...]]  (maps old keys to turn ids,
  catalog model ids and device keys)
  [--include-standard]
  (--baseline-judged=judged.json takes a baseline that is already judged)`);
    process.exit(2);
  }
  const target = path.resolve(args.known ?? KNOWN_FAILURES_FILE);
  let judgedFile = args['baseline-judged']
    ? path.resolve(args['baseline-judged'])
    : null;
  if (!judgedFile) {
    judgedFile = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'release-gate-')),
      'baseline-judged.json'
    );
    judgeRuns(path.resolve(args.baseline), judgedFile);
  }
  const judgedBaseline = JSON.parse(fs.readFileSync(judgedFile, 'utf8'));
  const previous = fs.existsSync(target)
    ? loadKnownFailures(target, judgedBaseline.catalog)
    : [];
  const tags = generateKnownFailures(
    judgedBaseline.runs,
    args.since,
    previous,
    {
      includeStandard: !!args['include-standard'],
      catalog: judgedBaseline.catalog,
    }
  );
  fs.writeFileSync(target, `${JSON.stringify(tags, null, 2)}\n`);
  console.log(`${tags.length} known failures written to ${target}`);
  process.exit(0);
}

const logRaised = ({ raised, refused }, file) => {
  for (const item of refused) {
    console.log(
      `refused a run of ${item.device}: score v${item.scoreVersion} on scenario set ${item.scenarioSetVersion} does not mix with the records`
    );
  }
  for (const item of raised) {
    console.log(
      `new record on ${item.device}: ${item.what} ${item.previous} -> ${item.current}`
    );
  }
  console.log(`${raised.length} records raised, saved to ${file}`);
};

if (args['update-records'] && args.judged) {
  const target = path.resolve(args.records ?? RECORDS_FILE);
  logRaised(updateRecords(path.resolve(args.judged), target), target);
  process.exit(0);
}

if (!args.out) {
  console.error(`usage: node scripts/release-gate/run.mjs --out=DIR
  [--seeds=1016,2016,3016] [--phone-seeds=1016]
  [--ios-sim=UDID[,UDID]] [--ios-app=PrivateMind.app]
  [--ios-device=UDID] [--ios-device-app=PrivateMind.app]
  [--android=SERIAL[,SERIAL]] [--apk=app-release.apk]
  [--bundle=com.swmansion.privatemind.gate]
  [--baseline=runs.json] [--known=known-failures.json] [--upload-tag=TAG]
  [--skip-install] [--skip-start] [--mode=wide|standard] [--update-records [--records=records.json]]
  (--update-records --judged=judged.json raises the records from an earlier
  judged run without running anything)`);
  process.exit(2);
}

const out = path.resolve(args.out);
const bundle = args.bundle ?? 'com.swmansion.privatemind.gate';
const seeds = list(args.seeds ?? '1016,2016,3016').map(Number);
const phoneSeeds = args['phone-seeds']
  ? list(args['phone-seeds']).map(Number)
  : seeds;
fs.mkdirSync(out, { recursive: true });

const run = (cmd, cmdArgs, options = {}) =>
  execFileSync(cmd, cmdArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
const log = (message) =>
  console.log(`${new Date().toISOString().slice(11, 19)} ${message}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const mode = ['wide', 'standard'].includes(args.mode) ? args.mode : 'full';
const linkFor = (seed) =>
  `private-mind:///dev-benchmark?mode=${mode}&seed=${seed}&autostart=1`;

const targets = [
  ...list(args['ios-sim']).map((id) => ({
    kind: 'sim',
    id,
    app: args['ios-app'],
  })),
  ...list(args['ios-device']).map((id) => ({
    kind: 'device',
    id,
    app: args['ios-device-app'],
  })),
  ...list(args.android).map((id) => ({ kind: 'android', id, app: args.apk })),
];
if (!targets.length) {
  console.error('no device given');
  process.exit(2);
}

const install = (target) => {
  if (!target.app)
    throw new Error(`no app given for ${target.kind} ${target.id}`);
  if (target.kind === 'sim')
    run('xcrun', ['simctl', 'install', target.id, target.app]);
  if (target.kind === 'device')
    run('xcrun', [
      'devicectl',
      'device',
      'install',
      'app',
      '--device',
      target.id,
      target.app,
    ]);
  if (target.kind === 'android')
    run('adb', ['-s', target.id, 'install', '-r', target.app]);
};

const start = (target, seed) => {
  const link = linkFor(seed);
  if (target.kind === 'sim')
    run('xcrun', ['simctl', 'openurl', target.id, link]);
  if (target.kind === 'device')
    run('xcrun', [
      'devicectl',
      'device',
      'process',
      'launch',
      '--device',
      target.id,
      '--terminate-existing',
      '--payload-url',
      link,
      bundle,
    ]);
  if (target.kind === 'android')
    run('adb', [
      '-s',
      target.id,
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-d',
      `'${link}'`,
      '-p',
      bundle,
    ]);
};

const reportsOf = (target) => {
  const dir = path.join(out, 'raw', `${target.kind}-${target.id}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  try {
    if (target.kind === 'sim') {
      const container = run('xcrun', [
        'simctl',
        'get_app_container',
        target.id,
        bundle,
        'data',
      ]).trim();
      fs.cpSync(path.join(container, 'Documents', 'dev-benchmark'), dir, {
        recursive: true,
      });
    }
    if (target.kind === 'device')
      run('xcrun', [
        'devicectl',
        'device',
        'copy',
        'from',
        '--device',
        target.id,
        '--domain-type',
        'appDataContainer',
        '--domain-identifier',
        bundle,
        '--user',
        'mobile',
        '--source',
        'Documents/dev-benchmark',
        '--destination',
        dir,
      ]);
    if (target.kind === 'android')
      run('adb', [
        '-s',
        target.id,
        'pull',
        `/sdcard/Android/data/${bundle}/files/dev-benchmark/.`,
        dir,
      ]);
  } catch {
    return [];
  }
  const files = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.json')) files.push(full);
    }
  };
  walk(dir);
  return files.flatMap((file) => {
    try {
      return [{ file, report: JSON.parse(fs.readFileSync(file, 'utf8')) }];
    } catch {
      return [];
    }
  });
};

const waitForRun = async (target, seed, startedAfter) => {
  const deadline = Date.now() + RUN_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const match = reportsOf(target)
      .filter(
        ({ report }) =>
          report.mode === mode &&
          report.seed === seed &&
          report.startedAt >= startedAfter
      )
      .sort((a, b) => b.report.startedAt.localeCompare(a.report.startedAt))[0];
    if (match?.report.finishedAt) {
      const kept = path.join(
        out,
        'reports',
        `${target.kind}-${target.id}-seed${seed}.json`
      );
      fs.mkdirSync(path.dirname(kept), { recursive: true });
      fs.copyFileSync(match.file, kept);
      log(
        `${target.kind} ${target.id} seed ${seed}: finished (${match.report.models.length} models)`
      );
      return {
        label: `${match.report.device?.name ?? target.id} · seed ${seed}`,
        file: kept,
        simulator: target.kind === 'sim',
      };
    }
    if (match)
      log(
        `${target.kind} ${target.id} seed ${seed}: ${match.report.models.length} models so far`
      );
  }
  throw new Error(
    `${target.kind} ${target.id} seed ${seed} did not finish in time`
  );
};

const runTarget = async (target, targetSeeds) => {
  if (!args['skip-install']) {
    log(`installing on ${target.kind} ${target.id}`);
    install(target);
  }
  const results = [];
  for (const seed of targetSeeds) {
    const startedAfter = new Date().toISOString();
    if (!args['skip-start']) {
      log(`starting seed ${seed} on ${target.kind} ${target.id}`);
      start(target, seed);
    }
    results.push(
      await waitForRun(target, seed, args['skip-start'] ? '' : startedAfter)
    );
  }
  return results;
};

const sims = targets.filter((t) => t.kind === 'sim');
const others = targets.filter((t) => t.kind !== 'sim');
const simPlans = sims.map((sim, index) => [
  sim,
  seeds.filter((_, i) => i % sims.length === index),
]);
const plans = [...simPlans, ...others.map((target) => [target, phoneSeeds])];

const judged = (
  await Promise.all(plans.map(([target, s]) => runTarget(target, s)))
).flat();
const runsPath = path.join(out, 'runs.json');
fs.writeFileSync(
  runsPath,
  JSON.stringify(
    judged.map(({ label, file, simulator }) => ({
      label,
      simulator,
      report: JSON.parse(fs.readFileSync(file, 'utf8')),
    }))
  )
);

const judge = judgeRuns;

const judgeOutput = path.join(out, 'judged.json');
log('judging with the current checks');
judge(runsPath, judgeOutput);

if (args['update-records']) {
  const target = path.resolve(args.records ?? RECORDS_FILE);
  logRaised(updateRecords(judgeOutput, target), target);
}

const baselineJudged = args.baseline
  ? path.join(out, 'baseline-judged.json')
  : null;
if (baselineJudged) {
  log('judging the baseline runs with the same checks');
  judge(path.resolve(args.baseline), baselineJudged);
}

const reportPath = path.join(out, 'release-gate.md');
let verdict = 0;
try {
  run('node', [
    path.join(ROOT, 'scripts/release-gate/report.mjs'),
    `--current=${judgeOutput}`,
    ...(baselineJudged ? [`--baseline=${baselineJudged}`] : []),
    ...(args.known ? [`--known=${args.known}`] : []),
    `--out=${reportPath}`,
  ]);
} catch (error) {
  verdict = error.status ?? 1;
}
log(`report: ${reportPath} (${verdict ? 'FAIL' : 'PASS'})`);

if (args['upload-tag']) {
  run(
    'gh',
    [
      'release',
      'upload',
      args['upload-tag'],
      reportPath,
      judgeOutput,
      runsPath,
      '--clobber',
    ],
    { cwd: ROOT }
  );
  log(`attached to release ${args['upload-tag']}`);
}
process.exit(verdict);
