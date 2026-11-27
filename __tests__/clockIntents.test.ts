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
});
