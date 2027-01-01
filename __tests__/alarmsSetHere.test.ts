import {
  forgetAlarmSet,
  lastAlarmSet,
  rememberAlarmSet,
} from '../utils/tools/alarmsSetHere';

describe('the alarm set last', () => {
  it('is forgotten once that alarm is removed, but not when another one is', () => {
    rememberAlarmSet({ hour: 16, minute: 0 });
    forgetAlarmSet({ hour: 7, minute: 0 });
    expect(lastAlarmSet()).toEqual({ hour: 16, minute: 0 });
    forgetAlarmSet({ hour: 16, minute: 0 });
    expect(lastAlarmSet()).toBeNull();
  });
});
