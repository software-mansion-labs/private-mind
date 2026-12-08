const loadOn = (os: string, nativeModule: unknown) => {
  jest.resetModules();
  (require('react-native').Platform as { OS: string }).OS = os;
  const requireOptionalNativeModule = jest.fn(() => nativeModule);
  jest.doMock('expo', () => ({ requireOptionalNativeModule }));
  const { readLseAtomicsFromHwcap } =
    require('../modules/cpu-features') as typeof import('../modules/cpu-features');
  return { readLseAtomicsFromHwcap, requireOptionalNativeModule };
};

afterEach(() => {
  jest.dontMock('expo');
});

describe('readLseAtomicsFromHwcap', () => {
  it.each(['present', 'absent', 'not-arm64'])(
    'passes on what the kernel reports: %s',
    (reported) => {
      const { readLseAtomicsFromHwcap } = loadOn('android', {
        readLseAtomics: () => reported,
      });
      expect(readLseAtomicsFromHwcap()).toBe(reported);
    }
  );

  it('does not know when the native module is missing from the build', () => {
    const { readLseAtomicsFromHwcap } = loadOn('android', null);
    expect(readLseAtomicsFromHwcap()).toBe('unknown');
  });

  it('does not know when the native library failed to load', () => {
    const { readLseAtomicsFromHwcap } = loadOn('android', {
      readLseAtomics: () => 'unknown',
    });
    expect(readLseAtomicsFromHwcap()).toBe('unknown');
  });

  it('does not know when the native call throws', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { readLseAtomicsFromHwcap } = loadOn('android', {
      readLseAtomics: () => {
        throw new Error('UnsatisfiedLinkError');
      },
    });
    expect(readLseAtomicsFromHwcap()).toBe('unknown');
    warn.mockRestore();
  });

  it('does not trust an answer it does not recognise', () => {
    const { readLseAtomicsFromHwcap } = loadOn('android', {
      readLseAtomics: () => 'yes',
    });
    expect(readLseAtomicsFromHwcap()).toBe('unknown');
  });

  it('never looks for the native module on iOS', () => {
    const { readLseAtomicsFromHwcap, requireOptionalNativeModule } = loadOn(
      'ios',
      { readLseAtomics: () => 'present' }
    );
    expect(readLseAtomicsFromHwcap()).toBe('unknown');
    expect(requireOptionalNativeModule).not.toHaveBeenCalled();
  });
});
