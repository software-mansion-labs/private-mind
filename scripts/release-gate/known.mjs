import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../..'
);
export const KNOWN_FAILURES_FILE = path.join(
  ROOT,
  'scripts/release-gate/known-failures.json'
);
const UNNAMED_CHECK = '(unnamed)';

const RAM_CLASS_TOLERANCE_GB = 0.15;
const SIMULATOR_SUFFIX = 'simulator';
const LEGACY_DEVICE_KEY = /^(.+) · (\d+(?:\.\d+)?) GB \((\w+)(, simulator)?\)$/;

export const deviceName = (run) => run.device?.name ?? '?';

export const ramClass = (ramGB) => Math.ceil(ramGB - RAM_CLASS_TOLERANCE_GB);

export const formatDeviceKey = (hardware, ramGB, platform, simulator) =>
  [
    hardware,
    `${ramClass(Number(ramGB))} GB`,
    platform,
    ...(simulator ? [SIMULATOR_SUFFIX] : []),
  ].join(' · ');

export const deviceKey = (run) =>
  run.deviceKey ??
  formatDeviceKey(
    run.device?.hardwareModel ?? deviceName(run),
    run.device?.ramGB ?? '?',
    run.device?.platform ?? '?',
    run.simulator
  );

export const migrateDeviceKey = (key) => {
  const match = LEGACY_DEVICE_KEY.exec(key ?? '');
  if (!match) return key;
  return formatDeviceKey(match[1], match[2], match[3], !!match[4]);
};

const standardTurnId = (tag) =>
  tag.item && tag.suite ? `std.${tag.suite}.${tag.item}` : undefined;

export const turnKeyOf = (turn) =>
  turn.turnId ?? standardTurnId(turn) ?? `${turn.scenario}#${turn.index + 1}`;

export const modelKeyOf = (model) => model.catalogId ?? model.name;

export const migrateTag = (tag, catalog) => {
  const { scenario, turn, ...rest } = tag;
  const turnId =
    tag.turnId ??
    standardTurnId(tag) ??
    catalog?.scenarios?.[scenario]?.turnIds?.[Number(turn) - 1] ??
    `${scenario}#${turn}`;
  return {
    ...rest,
    ...(tag.device === undefined
      ? {}
      : { device: migrateDeviceKey(tag.device) }),
    model: catalog?.models?.[tag.model] ?? tag.model,
    turnId,
  };
};

export const migrateTags = (tags, catalog) =>
  tags.map((tag) => migrateTag(tag, catalog));

export const judgeRuns = (input, output) =>
  execFileSync('npx', ['jest', '-c', 'scripts/release-gate/jest.config.js', '/judge\\.test'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      RELEASE_GATE_JUDGE_INPUT: input,
      RELEASE_GATE_JUDGE_OUTPUT: output,
    },
  });

export const catalogOf = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-gate-catalog-'));
  const output = path.join(dir, 'catalog.json');
  execFileSync('npx', ['jest', '-c', 'scripts/release-gate/jest.config.js', '/judge\\.test'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, RELEASE_GATE_CATALOG_OUTPUT: output },
  });
  return JSON.parse(fs.readFileSync(output, 'utf8'));
};

export const failingChecks = (turn) => {
  if (turn.after !== 'fail') return [];
  const checks = turn.afterChecks ?? turn.checks ?? [];
  return checks.length ? checks : [UNNAMED_CHECK];
};

const entryKey = (device, model, turnId, check, variant, item) =>
  [
    device,
    model,
    turnId,
    check,
    ...(variant ? [variant] : []),
    ...(item ? [item] : []),
  ].join('|');

const matchesTag = (tag, device, model, turnId, check, variant, item) =>
  (tag.device === undefined || tag.device === device) &&
  tag.model === model &&
  tag.turnId === turnId &&
  tag.check === check &&
  (tag.variant ?? undefined) === (variant ?? undefined) &&
  (tag.item ?? undefined) === (item ?? undefined);

export const measuredStandardTurns = (model) =>
  (model.standardTurns ?? []).filter((turn) => !turn.skipped);

const turnsWithVariants = (model, includeStandard) => [
  ...model.turns,
  ...(model.variantTurns ?? []),
  ...(includeStandard ? measuredStandardTurns(model) : []),
];

export const loadKnownFailures = (file = KNOWN_FAILURES_FILE, catalog) => {
  const tags = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(tags)) throw new Error(`${file} must hold an array`);
  return migrateTags(tags, catalog);
};

export const generateKnownFailures = (
  runs,
  since,
  previous = [],
  { includeStandard = false, catalog } = {}
) => {
  const earlier = migrateTags(previous, catalog);
  const found = new Map();
  for (const run of runs) {
    for (const model of run.models) {
      for (const turn of turnsWithVariants(model, includeStandard)) {
        for (const check of failingChecks(turn)) {
          const entry = {
            device: deviceKey(run),
            model: modelKeyOf(model),
            turnId: turnKeyOf(turn),
            check,
            ...(turn.variant ? { variant: turn.variant } : {}),
            ...(turn.item ? { suite: turn.suite, item: turn.item } : {}),
          };
          const key = entryKey(
            entry.device,
            entry.model,
            entry.turnId,
            entry.check,
            entry.variant,
            entry.item
          );
          if (found.has(key)) continue;
          const before = earlier.find((tag) =>
            matchesTag(
              tag,
              entry.device,
              entry.model,
              entry.turnId,
              entry.check,
              entry.variant,
              entry.item
            )
          );
          found.set(key, {
            ...entry,
            ...(before?.note ? { note: before.note } : {}),
            since: before?.since ?? since,
          });
        }
      }
    }
  }
  return [...found.values()].sort((a, b) =>
    entryKey(
      a.device,
      a.model,
      a.turnId,
      a.check,
      a.variant,
      a.item
    ).localeCompare(
      entryKey(b.device, b.model, b.turnId, b.check, b.variant, b.item)
    )
  );
};

export const classify = ({ current, baseline, tags: rawTags, catalog }) => {
  const tags = migrateTags(rawTags, catalog);
  const baselineTurns = new Set();
  for (const run of baseline ?? []) {
    for (const model of run.models) {
      for (const turn of [...model.turns, ...measuredStandardTurns(model)]) {
        baselineTurns.add(
          `${deviceKey(run)}|${modelKeyOf(model)}|${turnKeyOf(turn)}`
        );
      }
    }
  }
  const failing = new Map();
  const ran = new Map();
  for (const run of current) {
    const key = deviceKey(run);
    for (const model of run.models) {
      for (const turn of [...model.turns, ...measuredStandardTurns(model)]) {
        const turnId = `${key}|${modelKeyOf(model)}|${turnKeyOf(turn)}`;
        const number = turn.index + 1;
        ran.set(turnId, {
          key,
          modelId: modelKeyOf(model),
          model: model.name,
          turnId: turnKeyOf(turn),
          scenario: turn.scenario,
          number,
          item: turn.item,
        });
        const isNew = !baselineTurns.has(turnId);
        for (const check of failingChecks(turn)) {
          const id = `${turnId}|${check}`;
          const entry = failing.get(id) ?? {
            device: key,
            model: model.name,
            modelId: modelKeyOf(model),
            turnId: turnKeyOf(turn),
            scenario: turn.scenario,
            turn: number,
            language: turn.language,
            check,
            ...(turn.item
              ? { standard: true, suite: turn.suite, item: turn.item }
              : {}),
            seeds: new Set(),
            status: isNew
              ? 'new'
              : tags.some((tag) =>
                    matchesTag(
                      tag,
                      key,
                      modelKeyOf(model),
                      turnKeyOf(turn),
                      check,
                      undefined,
                      turn.item
                    )
                  )
                ? 'known'
                : 'regression',
          };
          entry.seeds.add(run.seed);
          failing.set(id, entry);
        }
      }
    }
  }
  const fixed = new Map();
  for (const tag of tags) {
    for (const [turnId, turn] of ran) {
      if (
        (tag.device !== undefined && tag.device !== turn.key) ||
        tag.variant !== undefined ||
        tag.model !== turn.modelId ||
        tag.turnId !== turn.turnId ||
        (tag.item ?? undefined) !== (turn.item ?? undefined)
      )
        continue;
      const id = `${turnId}|${tag.check}`;
      if (failing.has(id) || fixed.has(id)) continue;
      fixed.set(id, {
        device: turn.key,
        model: turn.model,
        modelId: turn.modelId,
        turnId: turn.turnId,
        scenario: turn.scenario,
        turn: turn.number,
        check: tag.check,
        since: tag.since,
        ...(turn.item ? { standard: true, item: turn.item } : {}),
      });
    }
  }
  const byStatus = (status, standard) =>
    [...failing.values()].filter(
      (entry) => entry.status === status && !!entry.standard === standard
    );
  const fixedOf = (standard) =>
    [...fixed.values()].filter((entry) => !!entry.standard === standard);
  return {
    regressions: byStatus('regression', false),
    known: byStatus('known', false),
    new: byStatus('new', false),
    fixed: fixedOf(false),
    standard: {
      regressions: byStatus('regression', true),
      known: byStatus('known', true),
      new: byStatus('new', true),
      fixed: fixedOf(true),
    },
  };
};
