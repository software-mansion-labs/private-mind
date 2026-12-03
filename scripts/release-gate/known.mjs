import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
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

export const deviceName = (run) => run.device?.name ?? '?';

export const deviceKey = (run) =>
  `${deviceName(run)} · ${run.device?.ramGB ?? '?'} GB (${run.device?.platform ?? '?'}${run.simulator ? ', simulator' : ''})`;

export const judgeRuns = (input, output) =>
  execFileSync('npx', ['jest', '-c', 'scripts/release-gate/jest.config.js'], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      RELEASE_GATE_JUDGE_INPUT: input,
      RELEASE_GATE_JUDGE_OUTPUT: output,
    },
  });

export const failingChecks = (turn) => {
  if (turn.after !== 'fail') return [];
  const checks = turn.afterChecks ?? turn.checks ?? [];
  return checks.length ? checks : [UNNAMED_CHECK];
};

const entryKey = (device, model, scenario, turn, check, variant, item) =>
  [
    device,
    model,
    scenario,
    turn,
    check,
    ...(variant ? [variant] : []),
    ...(item ? [item] : []),
  ].join('|');

const matchesTag = (tag, device, model, scenario, turn, check, variant, item) =>
  (tag.device === undefined || tag.device === device) &&
  tag.model === model &&
  tag.scenario === scenario &&
  String(tag.turn) === String(turn) &&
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

export const loadKnownFailures = (file = KNOWN_FAILURES_FILE) => {
  const tags = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(tags)) throw new Error(`${file} must hold an array`);
  return tags;
};

export const generateKnownFailures = (
  runs,
  since,
  previous = [],
  { includeStandard = false } = {}
) => {
  const found = new Map();
  for (const run of runs) {
    for (const model of run.models) {
      for (const turn of turnsWithVariants(model, includeStandard)) {
        for (const check of failingChecks(turn)) {
          const entry = {
            device: deviceKey(run),
            model: model.name,
            scenario: turn.scenario,
            turn: turn.index + 1,
            check,
            ...(turn.variant ? { variant: turn.variant } : {}),
            ...(turn.item ? { suite: turn.suite, item: turn.item } : {}),
          };
          const key = entryKey(
            entry.device,
            entry.model,
            entry.scenario,
            entry.turn,
            entry.check,
            entry.variant,
            entry.item
          );
          if (found.has(key)) continue;
          const before = previous.find((tag) =>
            matchesTag(
              tag,
              entry.device,
              entry.model,
              entry.scenario,
              entry.turn,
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
      a.scenario,
      String(a.turn).padStart(4, '0'),
      a.check,
      a.variant,
      a.item
    ).localeCompare(
      entryKey(
        b.device,
        b.model,
        b.scenario,
        String(b.turn).padStart(4, '0'),
        b.check,
        b.variant,
        b.item
      )
    )
  );
};

export const classify = ({ current, baseline, tags }) => {
  const baselineTurns = new Set();
  for (const run of baseline ?? []) {
    for (const model of run.models) {
      for (const turn of [...model.turns, ...measuredStandardTurns(model)]) {
        baselineTurns.add(
          `${deviceKey(run)}|${model.name}|${turn.scenario}|${turn.index}`
        );
      }
    }
  }
  const failing = new Map();
  const ran = new Map();
  for (const run of current) {
    const key = deviceKey(run);
    const name = key;
    for (const model of run.models) {
      for (const turn of [...model.turns, ...measuredStandardTurns(model)]) {
        const turnId = `${key}|${model.name}|${turn.scenario}|${turn.index}`;
        const number = turn.index + 1;
        ran.set(turnId, {
          key,
          name,
          model: model.name,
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
                      name,
                      model.name,
                      turn.scenario,
                      number,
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
        (tag.device !== undefined && tag.device !== turn.name) ||
        tag.variant !== undefined ||
        tag.model !== turn.model ||
        tag.scenario !== turn.scenario ||
        String(tag.turn) !== String(turn.number) ||
        (tag.item ?? undefined) !== (turn.item ?? undefined)
      )
        continue;
      const id = `${turnId}|${tag.check}`;
      if (failing.has(id) || fixed.has(id)) continue;
      fixed.set(id, {
        device: turn.key,
        model: turn.model,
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
