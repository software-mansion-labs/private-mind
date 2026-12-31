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

const NATIVE_CAUSE_MARKER = '→ Caused by: ';

const withOnlyTheReason = async (work: () => Promise<boolean>) => {
  try {
    return await work();
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    throw new Error(message.split(NATIVE_CAUSE_MARKER).pop(), { cause: error });
  }
};

export const setClockTimer = (
  seconds: number,
  label: string
): Promise<boolean> =>
  withOnlyTheReason(
    async () => (await nativeModule?.setTimer(seconds, label)) ?? false
  );

export const setClockAlarm = (
  hour: number,
  minute: number,
  label: string
): Promise<boolean> =>
  withOnlyTheReason(
    async () => (await nativeModule?.setAlarm(hour, minute, label)) ?? false
  );

export const dismissClockAlarm = (
  hour: number,
  minute: number
): Promise<boolean> =>
  withOnlyTheReason(
    async () => (await nativeModule?.dismissAlarm(hour, minute)) ?? false
  );
