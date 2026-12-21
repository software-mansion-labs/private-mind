import { requireOptionalNativeModule } from 'expo';

interface NativeClockIntents {
  isAvailable: () => boolean;
  setTimer: (seconds: number, label: string) => Promise<boolean>;
  setAlarm: (hour: number, minute: number, label: string) => Promise<boolean>;
  dismissAlarm: (hour: number, minute: number) => Promise<boolean>;
}

const nativeModule =
  requireOptionalNativeModule<NativeClockIntents>('ClockIntents');

export const hasClockApp = (): boolean => {
  try {
    return nativeModule?.isAvailable() ?? false;
  } catch {
    return false;
  }
};

export const setClockTimer = async (
  seconds: number,
  label: string
): Promise<boolean> => (await nativeModule?.setTimer(seconds, label)) ?? false;

export const setClockAlarm = async (
  hour: number,
  minute: number,
  label: string
): Promise<boolean> =>
  (await nativeModule?.setAlarm(hour, minute, label)) ?? false;

export const dismissClockAlarm = async (
  hour: number,
  minute: number
): Promise<boolean> =>
  (await nativeModule?.dismissAlarm(hour, minute)) ?? false;
