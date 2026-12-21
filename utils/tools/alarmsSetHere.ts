import type { ClockTime } from './actionTools';

let lastSet: ClockTime | null = null;

export const rememberAlarmSet = (time: ClockTime): void => {
  lastSet = time;
};

export const lastAlarmSet = (): ClockTime | null => lastSet;

export const forgetAlarmSet = ({ hour, minute }: ClockTime): void => {
  if (lastSet?.hour === hour && lastSet.minute === minute) lastSet = null;
};
