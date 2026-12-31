const loadWithNativeModule = (nativeModule: unknown) => {
  jest.resetModules();
  jest.doMock('expo', () => ({
    requireOptionalNativeModule: () => nativeModule,
  }));
  return require('../modules/display-corners') as typeof import('../modules/display-corners');
};

describe('getDisplayCornerRadius', () => {
  it('returns the radius the platform reports', async () => {
    const { getDisplayCornerRadius } = loadWithNativeModule({
      getCornerRadius: () => Promise.resolve(62),
    });

    await expect(getDisplayCornerRadius()).resolves.toBe(62);
  });

  it('keeps corners straight when the native module is missing', async () => {
    const { getDisplayCornerRadius } = loadWithNativeModule(null);

    await expect(getDisplayCornerRadius()).resolves.toBe(0);
  });

  it('keeps corners straight when the native read fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { getDisplayCornerRadius } = loadWithNativeModule({
      getCornerRadius: () => Promise.reject(new Error('no window')),
    });

    await expect(getDisplayCornerRadius()).resolves.toBe(0);
    warn.mockRestore();
  });
});

describe('getDisplayCornerRadii', () => {
  it('keeps each corner the platform reports, as on the iPhone Duo cover display', async () => {
    const coverDisplay = {
      topLeft: 8,
      topRight: 55,
      bottomLeft: 8,
      bottomRight: 55,
    };
    const { getDisplayCornerRadii } = loadWithNativeModule({
      getCornerRadius: () => Promise.resolve(8),
      getCornerRadii: () => Promise.resolve(coverDisplay),
    });

    await expect(getDisplayCornerRadii()).resolves.toEqual(coverDisplay);
  });

  it('spreads a single radius to every corner where only that is reported', async () => {
    const { getDisplayCornerRadii, uniformCornerRadii } = loadWithNativeModule({
      getCornerRadius: () => Promise.resolve(40),
    });

    await expect(getDisplayCornerRadii()).resolves.toEqual(
      uniformCornerRadii(40)
    );
  });

  it('keeps corners straight when the native module is missing', async () => {
    const { getDisplayCornerRadii, STRAIGHT_CORNERS } =
      loadWithNativeModule(null);

    await expect(getDisplayCornerRadii()).resolves.toEqual(STRAIGHT_CORNERS);
  });
});
