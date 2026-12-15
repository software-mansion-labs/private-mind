import type { ErrorUtils } from 'react-native';
import { ERROR_REPORTS_FILE_NAME } from '../constants/error-report';

const mockReportException = jest.fn();
jest.mock('react-native/Libraries/Core/NativeExceptionsManager', () => ({
  __esModule: true,
  default: { reportException: (data: unknown) => mockReportException(data) },
}));

type Handler = ReturnType<ErrorUtils['getGlobalHandler']>;

const REPORTS_URI = `file:///documents/${ERROR_REPORTS_FILE_NAME}`;

const fakeErrorUtils = (previous: Handler) => {
  let current: Handler = previous;
  return {
    getGlobalHandler: () => current,
    setGlobalHandler: (handler: Handler) => {
      current = handler;
    },
    current: () => current,
  };
};

type FileSystemMock = typeof import('../__mocks__/expo-file-system');

let fileSystem: FileSystemMock;

const loadHandlerModule = (): typeof import('../utils/globalErrorHandler') => {
  let loaded: typeof import('../utils/globalErrorHandler') | undefined;
  jest.isolateModules(() => {
    fileSystem = require('expo-file-system');
    loaded = require('../utils/globalErrorHandler');
  });
  return loaded!;
};

const storedReports = () =>
  JSON.parse(fileSystem.writtenFiles.get(REPORTS_URI) ?? '[]');

const installWithPrevious = (previous: Handler = jest.fn()) => {
  const errorUtils = fakeErrorUtils(previous);
  loadHandlerModule().installGlobalErrorHandler(errorUtils);
  return { errorUtils, previous, handler: errorUtils.current() };
};

beforeEach(() => {
  mockReportException.mockClear();
});

describe('the global JS error handler', () => {
  it('saves a report and passes the error on to the previous handler', () => {
    const { previous, handler } = installWithPrevious();
    const error = new TypeError('model is undefined');

    handler(error, true);

    expect(previous).toHaveBeenCalledTimes(1);
    expect(previous).toHaveBeenCalledWith(error, true);
    expect(storedReports()).toEqual([
      expect.objectContaining({
        source: 'global-handler',
        fatal: true,
        name: 'TypeError',
        message: 'model is undefined',
      }),
    ]);
  });

  it('chains synchronously, so a dev build still shows the error', () => {
    const calls: string[] = [];
    const { handler } = installWithPrevious(() => calls.push('previous'));

    handler(new Error('boom'), false);
    calls.push('after handler');

    expect(calls).toEqual(['previous', 'after handler']);
  });

  it('installs only once', () => {
    const previous = jest.fn();
    const errorUtils = fakeErrorUtils(previous);
    const { installGlobalErrorHandler } = loadHandlerModule();

    installGlobalErrorHandler(errorUtils);
    installGlobalErrorHandler(errorUtils);
    errorUtils.current()(new Error('once'), false);

    expect(previous).toHaveBeenCalledTimes(1);
    expect(storedReports()).toHaveLength(1);
  });

  it('hands the previous handler an Error with a message for a thrown non-Error', () => {
    const { previous, handler } = installWithPrevious();

    handler(undefined, true);

    const passed = (previous as jest.Mock).mock.calls[0][0];
    expect(passed).toBeInstanceOf(Error);
    expect(passed.message).toBe('Non-Error value thrown: undefined');
  });

  it('still chains the original error when saving the report fails', () => {
    const { previous, handler } = installWithPrevious();
    (fileSystem.File as jest.Mock).mockImplementation(() => {
      throw new Error('disk full');
    });
    const error = new Error('original');

    expect(() => handler(error, true)).not.toThrow();
    expect(previous).toHaveBeenCalledWith(error, true);
  });

  it('still chains a hostile thrown value whose properties throw', () => {
    const { previous, handler } = installWithPrevious();
    const hostile = new Proxy(
      {},
      {
        get: () => {
          throw new Error('trap');
        },
      }
    );

    expect(() => handler(hostile, true)).not.toThrow();
    expect((previous as jest.Mock).mock.calls[0][0]).toBe(hostile);
    expect((previous as jest.Mock).mock.calls[0][1]).toBe(true);
  });

  it('records an error the previous handler raises, then chains it too', () => {
    const errorUtils = fakeErrorUtils(jest.fn());
    let raised = false;
    const previous = jest.fn(() => {
      if (raised) return;
      raised = true;
      errorUtils.current()(new Error('second'), false);
    });
    errorUtils.setGlobalHandler(previous);
    loadHandlerModule().installGlobalErrorHandler(errorUtils);

    errorUtils.current()(new Error('first'), false);

    expect(previous).toHaveBeenCalledTimes(2);
    expect(storedReports().map((r: { message: string }) => r.message)).toEqual([
      'second',
      'first',
    ]);
  });

  it('does not loop when saving a report raises another error', () => {
    const { errorUtils, previous, handler } = installWithPrevious();
    const fileMock = fileSystem.File as jest.Mock;
    const createFile = fileMock.getMockImplementation()!;
    let inner: Error | undefined;
    fileMock.mockImplementation((...args: unknown[]) => {
      if (!inner) {
        inner = new Error('raised while saving');
        errorUtils.current()(inner, false);
      }
      return createFile(...args);
    });

    handler(new Error('outer'), true);

    expect(previous).toHaveBeenCalledTimes(2);
    expect((previous as jest.Mock).mock.calls[0][0]).toBe(inner);
    expect(storedReports().map((r: { message: string }) => r.message)).toEqual([
      'outer',
    ]);
  });

  it('leaves console.error alone, so release builds keep logging it', () => {
    const consoleError = console.error;
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { handler } = installWithPrevious();

    handler(new Error('quiet'), false);

    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(console.error).toBe(consoleError);
  });
});

describe('the message React Native sends to the native JavascriptException', () => {
  const reportThroughReactNative = (thrown: unknown) => {
    const ExceptionsManager =
      // eslint-disable-next-line @react-native/no-deep-imports
      require('react-native/Libraries/Core/ExceptionsManager').default;
    const globals = global as unknown as { __DEV__: boolean };
    const wasDev = globals.__DEV__;
    const consoleSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    globals.__DEV__ = false;
    try {
      const { handler } = installWithPrevious((error, isFatal) =>
        ExceptionsManager.handleException(error, isFatal ?? false)
      );
      handler(thrown, true);
    } finally {
      globals.__DEV__ = wasDev;
      consoleSpy.mockRestore();
    }
    return mockReportException.mock.calls[0][0] as { message: string };
  };

  it.each([
    ['undefined', undefined, 'Non-Error value thrown: undefined'],
    ['null', null, 'Non-Error value thrown: null'],
    ['an empty string', '', 'Non-Error value thrown: string ""'],
    ['an Error without a message', new Error(), 'Error: (no message)'],
    [
      'a plain object with a message',
      { name: 'RnExecutorchError', message: 'Module not loaded' },
      'RnExecutorchError: Module not loaded',
    ],
  ])('names the error when %s is thrown', (_label, thrown, expected) => {
    expect(reportThroughReactNative(thrown).message).toContain(expected);
  });

  it('keeps an ordinary error message as it was', () => {
    expect(reportThroughReactNative(new RangeError('index 7')).message).toBe(
      'RangeError: index 7'
    );
  });
});
