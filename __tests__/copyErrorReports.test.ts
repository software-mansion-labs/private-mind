import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { copyErrorReports } from '../utils/copyErrorReports';
import { buildErrorReport, type ErrorReport } from '../utils/errorReports';
import {
  ERROR_REPORT_COPIED_TOAST,
  ERROR_REPORT_COPY_FAILED_TOAST,
  errorReportText,
} from '../constants/copy/error-report';

const report = (
  message: string,
  overrides: Partial<ErrorReport> = {}
): ErrorReport => {
  const error = new TypeError(message);
  error.stack = `TypeError: ${message}\n    at render (address at index.android.bundle:1:4242)`;
  return {
    ...buildErrorReport(
      error,
      { source: 'global-handler', fatal: true },
      {
        route: '(drawer)/chat/[id]',
        modelName: 'LFM 3 VL 2B',
        appVersion: '1.4.3',
        buildNumber: '186',
        platform: 'android',
        osVersion: '36',
      },
      new Date('2026-12-08T10:00:00.000Z')
    ),
    ...overrides,
  };
};

beforeEach(() => jest.clearAllMocks());

describe('the copied error report text', () => {
  it('lists every field a reader needs, as plain text', () => {
    expect(errorReportText([report('x is undefined')])).toBe(
      [
        'Private Mind error report',
        '---',
        'TypeError: x is undefined',
        'Time: 2026-12-08T10:00:00.000Z',
        'Kind: unhandled error (app closed)',
        'App: 1.4.3 (186)',
        'System: android 36',
        'Screen: (drawer)/chat/[id]',
        'Model: LFM 3 VL 2B',
        'Stack:',
        'TypeError: x is undefined',
        '    at render (address at index.android.bundle:1:4242)',
      ].join('\n')
    );
  });

  it('names a screen error that did not close the app and a missing screen or model', () => {
    const text = errorReportText([
      report('bad render', {
        source: 'screen-boundary',
        fatal: false,
        route: null,
        modelName: null,
      }),
    ]);

    expect(text).toContain('Kind: screen error\n');
    expect(text).toContain('Screen: unknown');
    expect(text).toContain('Model: none');
  });

  it('puts every saved report in, newest first as stored', () => {
    const text = errorReportText([report('newest'), report('older')]);
    expect(text.indexOf('newest')).toBeLessThan(text.indexOf('older'));
    expect(text.split('---')).toHaveLength(3);
  });
});

describe('copying the error report', () => {
  it('puts the text on the clipboard and confirms with a toast', async () => {
    const reports = [report('x is undefined')];

    await copyErrorReports(reports);

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      errorReportText(reports)
    );
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: ERROR_REPORT_COPIED_TOAST })
    );
  });

  it('says so when the clipboard refuses the text', async () => {
    (Clipboard.setStringAsync as jest.Mock).mockRejectedValueOnce(
      new Error('clipboard unavailable')
    );
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(copyErrorReports([report('x')])).resolves.toBeUndefined();

    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: ERROR_REPORT_COPY_FAILED_TOAST })
    );
  });
});
