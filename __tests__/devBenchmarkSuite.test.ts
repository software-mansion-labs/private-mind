import { DEV_BENCHMARK_SCENARIOS } from '../utils/devBenchmark/scenarios';
import { STANDARD_SCENARIOS } from '../utils/devBenchmark/standard/suites';
import {
  deviceKeyOf,
  isLegacyDeviceKey,
  migrateDeviceKey,
  ramClassOf,
  runDeviceKey,
} from '../utils/devBenchmark/deviceKey';
import {
  catalogIdOf,
  isReferenceModel,
  REFERENCE_MODEL_IDS,
} from '../utils/devBenchmark/modelKeys';
import {
  SCENARIO_SET_VERSION,
  suiteHashFor,
  suiteHashOf,
  turnIdOf,
} from '../utils/devBenchmark/suite';

const PINNED_BASE_SUITE_HASHES: Record<number, string> = {
  2: 'fd12a1c94ccfce5b',
};

describe('scenario identity', () => {
  const everyTurn = [...DEV_BENCHMARK_SCENARIOS, ...STANDARD_SCENARIOS].flatMap(
    (scenario) => scenario.turns.map((turn) => turn.id)
  );

  it('gives every turn a unique stable id', () => {
    expect(everyTurn.every((id) => /^[A-Za-z0-9._&-]+$/.test(id))).toBe(true);
    expect(new Set(everyTurn).size).toBe(everyTurn.length);
  });

  it('gives every scenario a version', () => {
    for (const scenario of [
      ...DEV_BENCHMARK_SCENARIOS,
      ...STANDARD_SCENARIOS,
    ]) {
      expect(scenario.version).toBeGreaterThanOrEqual(1);
    }
  });

  it('finds a turn id from the scenario id and the position', () => {
    expect(turnIdOf(DEV_BENCHMARK_SCENARIOS, 'base-chat', 0)).toBe(
      'chat.greeting.pl'
    );
    expect(turnIdOf(DEV_BENCHMARK_SCENARIOS, 'base-chat', 99)).toBeUndefined();
  });
});

describe('suite hash', () => {
  it('is deterministic and changes with a prompt', () => {
    expect(suiteHashOf(DEV_BENCHMARK_SCENARIOS)).toBe(
      suiteHashOf(DEV_BENCHMARK_SCENARIOS)
    );
    const edited = DEV_BENCHMARK_SCENARIOS.map((scenario, at) =>
      at === 0
        ? {
            ...scenario,
            turns: [{ ...scenario.turns[0]!, prompt: 'hej' }],
          }
        : scenario
    );
    expect(suiteHashOf(edited)).not.toBe(suiteHashOf(DEV_BENCHMARK_SCENARIOS));
  });

  it('covers the standard suites only in the modes that run them', () => {
    expect(suiteHashFor('standard')).not.toBe(suiteHashFor('full'));
    expect(suiteHashFor('wide')).not.toBe(suiteHashFor('full'));
    expect(suiteHashFor('quick')).toBe(suiteHashFor('full'));
  });

  it('is pinned to the scenario set version so a prompt edit forces a bump', () => {
    expect(PINNED_BASE_SUITE_HASHES[SCENARIO_SET_VERSION]).toBe(
      suiteHashFor('full')
    );
  });
});

describe('device key', () => {
  const phone = {
    name: 'iPhone 17',
    hardwareModel: 'iPhone18,3',
    ramGB: 7.5,
    platform: 'ios',
  };

  it('builds from the hardware model, the RAM class and the platform', () => {
    expect(deviceKeyOf(phone, false)).toBe('iPhone18,3 · 8 GB · ios');
    expect(deviceKeyOf(phone, true)).toBe(
      'iPhone18,3 · 8 GB · ios · simulator'
    );
  });

  it('does not depend on the device id or the user device name', () => {
    expect(deviceKeyOf({ ...phone, name: "Kasia's phone" }, false)).toBe(
      deviceKeyOf(phone, false)
    );
  });

  it('rounds the reported RAM to the marketed size', () => {
    expect([3.8, 5.5, 7.2, 7.5, 11.4, 4].map(ramClassOf)).toEqual([
      4, 6, 8, 8, 12, 4,
    ]);
  });

  it('falls back to the device name for a report without a hardware model', () => {
    expect(
      deviceKeyOf({ name: 'iPhone SE', ramGB: 3.8, platform: 'ios' }, false)
    ).toBe('iPhone SE · 4 GB · ios');
  });

  it('prefers the key stamped on the report', () => {
    expect(
      runDeviceKey({
        deviceKey: 'stamped',
        device: { ...phone, id: 'uuid', osVersion: '27' },
      })
    ).toBe('stamped');
  });

  it('maps a legacy key to the new one', () => {
    const legacy = 'iPhone SE · 3.8 GB (ios, simulator)';
    expect(isLegacyDeviceKey(legacy)).toBe(true);
    expect(migrateDeviceKey(legacy)).toBe('iPhone SE · 4 GB · ios · simulator');
    expect(migrateDeviceKey('iPhone SE · 4 GB · ios')).toBe(
      'iPhone SE · 4 GB · ios'
    );
  });
});

describe('model keys', () => {
  it('maps display names to catalog ids and slugs unknown ones', () => {
    expect(catalogIdOf('Qwen 2.5 - 0.5B')).toBe('qwen2.5-0.5b');
    expect(catalogIdOf('Some New - Model 7B')).toBe('some-new-model-7b');
  });

  it('pins three reference models from different families', () => {
    expect(REFERENCE_MODEL_IDS).toHaveLength(3);
    expect(isReferenceModel({ modelName: 'LFM 2.5 - 1.2B' })).toBe(true);
    expect(isReferenceModel({ modelName: 'LFM 3 - 1.7B' })).toBe(false);
    expect(
      isReferenceModel({ modelName: 'Renamed', catalogId: 'qwen3.5-0.8b' })
    ).toBe(true);
  });
});
