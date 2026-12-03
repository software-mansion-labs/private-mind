import {
  isCooledDown,
  lowestAvailableMemory,
  stampTelemetry,
  telemetryFrom,
  waitForCoolDown,
  type DeviceTelemetry,
} from '../utils/devBenchmark/deviceTelemetry';

jest.mock('../modules/device-telemetry', () => ({
  readNativeTelemetry: () => null,
}));

const reading = (
  overrides: Partial<DeviceTelemetry> = {}
): DeviceTelemetry => ({
  thermalState: 'nominal',
  lowPowerMode: false,
  availableMemoryBytes: 2e9,
  batteryLevel: 0.8,
  ...overrides,
});

describe('device telemetry', () => {
  it('is null without the native module', () => {
    expect(telemetryFrom(null)).toBeNull();
    expect(stampTelemetry('before')).toBeNull();
  });

  it('keeps what the native snapshot says and nulls the rest', () => {
    expect(
      telemetryFrom({
        thermalState: 'serious',
        lowPowerMode: true,
        availableMemoryBytes: 1e9,
        batteryLevel: -1,
      })
    ).toEqual({
      thermalState: 'serious',
      lowPowerMode: true,
      availableMemoryBytes: 1e9,
      batteryLevel: null,
    });
    expect(telemetryFrom({ thermalState: 'unknown' })?.thermalState).toBeNull();
  });

  it('stamps a reading with a label and time', () => {
    const stamp = stampTelemetry('after load', () => reading());
    expect(stamp).toMatchObject({
      label: 'after load',
      thermalState: 'nominal',
    });
    expect(typeof stamp?.at).toBe('string');
  });

  it('waits for nominal only when telemetry exists', async () => {
    const sleep = jest.fn().mockResolvedValue(undefined);
    expect(await waitForCoolDown({ read: () => null, sleep })).toBe('skipped');
    expect(sleep).not.toHaveBeenCalled();
    const states = [
      reading({ thermalState: 'serious' }),
      reading({ thermalState: 'fair' }),
      reading({ thermalState: 'nominal' }),
    ];
    let at = 0;
    const result = await waitForCoolDown({
      read: () => states[Math.min(at++, states.length - 1)]!,
      sleep,
    });
    expect(result).toBe('cool');
    expect(isCooledDown(reading())).toBe(true);
  });

  it('gives up after the timeout', async () => {
    let clock = 0;
    const result = await waitForCoolDown({
      read: () => reading({ thermalState: 'serious' }),
      sleep: async (ms) => {
        clock += ms;
      },
      now: () => clock,
      timeoutMs: 30_000,
      pollMs: 10_000,
    });
    expect(result).toBe('timeout');
  });

  it('finds the lowest free memory across stamps', () => {
    const at = '2026-12-03T10:00:00.000Z';
    expect(
      lowestAvailableMemory([
        null,
        { ...reading({ availableMemoryBytes: 3e9 }), at, label: 'a' },
        { ...reading({ availableMemoryBytes: 1e9 }), at, label: 'b' },
      ])
    ).toBe(1e9);
    expect(lowestAvailableMemory([null])).toBeNull();
  });
});
