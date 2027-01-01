const loadWith = (native: unknown) => {
  jest.resetModules();
  jest.doMock('expo', () => ({ requireOptionalNativeModule: () => native }));
  return require('../modules/clock-intents') as typeof import('../modules/clock-intents');
};

describe('clock intents', () => {
  it('offers the Clock tools only when an app on the phone can take the intents', () => {
    expect(loadWith({ isAvailable: () => true }).hasClockApp()).toBe(true);
    expect(loadWith({ isAvailable: () => false }).hasClockApp()).toBe(false);
  });

  it('has no Clock tools where the native module does not exist, as on iOS', () => {
    expect(loadWith(null).hasClockApp()).toBe(false);
  });

  it('treats a failing availability check as no Clock app', () => {
    const throwing = {
      isAvailable: () => {
        throw new Error('no package manager');
      },
    };
    expect(loadWith(throwing).hasClockApp()).toBe(false);
  });

  it('reports a timer as not set when there is no native module', async () => {
    await expect(loadWith(null).setClockTimer(60, 'Tea')).resolves.toBe(false);
  });

  it('reports only the reason when the phone refuses a clock request', async () => {
    const refusing = async () => {
      throw new Error(
        "Calling the 'setAlarm' function has failed\n→ Caused by: alarms need iOS 26 or newer"
      );
    };
    const clock = loadWith({
      setTimer: refusing,
      setAlarm: refusing,
      dismissAlarm: refusing,
    });
    const onlyTheReason = /^alarms need iOS 26 or newer$/;
    await expect(clock.setClockTimer(60, 'Tea')).rejects.toThrow(onlyTheReason);
    await expect(clock.setClockAlarm(7, 30, 'Up')).rejects.toThrow(
      onlyTheReason
    );
    await expect(clock.dismissClockAlarm(7, 30)).rejects.toThrow(onlyTheReason);
  });

  it('names the switched-off permission and where it is, without saying who switched it off', async () => {
    const refusing = async () => {
      throw new Error(
        "Calling the 'setAlarm' function has failed\n→ Caused by: the user has not allowed Private Mind to set alarms. Alarms can be allowed in Settings > Private Mind > Alarms"
      );
    };
    const clock = loadWith({
      setTimer: refusing,
      setAlarm: refusing,
      dismissAlarm: refusing,
    });
    const permissionIsOff =
      /^alarm permission for Private Mind is off on this iPhone, so nothing was set\. .*Settings app, on the Private Mind page\.$/;
    await expect(clock.setClockAlarm(7, 30, 'Up')).rejects.toThrow(
      permissionIsOff
    );
    await expect(clock.setClockTimer(60, 'Tea')).rejects.toThrow(
      permissionIsOff
    );
  });
});
