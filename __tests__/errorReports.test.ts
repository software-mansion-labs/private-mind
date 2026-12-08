import { Platform } from 'react-native';
import {
  ERROR_REPORTS_FILE_NAME,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_ERROR_STACK_LINES,
  MAX_REPORTS_RECORDED_PER_SESSION,
  MAX_STORED_ERROR_REPORTS,
} from '../constants/error-report';

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '1.4.3',
  nativeBuildVersion: '186',
}));

const REPORTS_URI = `file:///documents/${ERROR_REPORTS_FILE_NAME}`;

type FileSystemMock = typeof import('../__mocks__/expo-file-system');
type ErrorReportsModule = typeof import('../utils/errorReports');

let fileSystem: FileSystemMock;
let reports: ErrorReportsModule;

beforeEach(() => {
  jest.isolateModules(() => {
    fileSystem = require('expo-file-system');
    reports = require('../utils/errorReports');
  });
});

const stored = () =>
  JSON.parse(fileSystem.writtenFiles.get(REPORTS_URI) ?? '[]');

const recordNonFatal = (message: string) =>
  reports.recordErrorReport(new Error(message), {
    source: 'global-handler',
    fatal: false,
  });

describe('a saved error report', () => {
  it('carries the error, the screen, the model, the app build and the system', () => {
    reports.noteErrorReportRoute('(drawer)/chat/[id]');
    reports.noteErrorReportModel('LFM 3 VL 2B');
    const error = new TypeError('cannot read property length');

    reports.recordErrorReport(error, {
      source: 'screen-boundary',
      fatal: false,
    });

    const [report] = stored();
    expect(report).toEqual({
      timestamp: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      source: 'screen-boundary',
      fatal: false,
      name: 'TypeError',
      message: 'cannot read property length',
      stack: expect.stringContaining('cannot read property length'),
      route: '(drawer)/chat/[id]',
      modelName: 'LFM 3 VL 2B',
      appVersion: '1.4.3',
      buildNumber: '186',
      platform: Platform.OS,
      osVersion: String(Platform.Version),
    });
  });

  it('trims a long message and a deep stack', () => {
    const error = new Error('x'.repeat(MAX_ERROR_MESSAGE_LENGTH * 3));
    error.stack = Array.from({ length: 200 }, (_, i) => `at f${i}`).join('\n');

    reports.recordErrorReport(error, {
      source: 'global-handler',
      fatal: true,
    });

    const [report] = stored();
    expect(report.message).toHaveLength(MAX_ERROR_MESSAGE_LENGTH);
    expect(report.stack.split('\n')).toHaveLength(MAX_ERROR_STACK_LINES);
  });

  it('records a thrown non-Error with a readable message', () => {
    reports.recordErrorReport(
      { code: 7 },
      {
        source: 'global-handler',
        fatal: true,
      }
    );

    expect(stored()[0].message).toBe(
      'Non-Error value thrown: object {"code":7}'
    );
  });
});

describe('the stored error reports', () => {
  it('keep only the newest few, newest first', () => {
    for (let i = 1; i <= MAX_STORED_ERROR_REPORTS + 3; i += 1) {
      recordNonFatal(`error ${i}`);
    }

    const messages = stored().map((r: { message: string }) => r.message);
    expect(messages).toHaveLength(MAX_STORED_ERROR_REPORTS);
    expect(messages[0]).toBe(`error ${MAX_STORED_ERROR_REPORTS + 3}`);
  });

  it('stop growing when one session floods them with errors', () => {
    const results = Array.from(
      { length: MAX_REPORTS_RECORDED_PER_SESSION + 5 },
      (_, i) => recordNonFatal(`flood ${i}`)
    );

    expect(results.filter(Boolean)).toHaveLength(
      MAX_REPORTS_RECORDED_PER_SESSION
    );
    expect(results.slice(MAX_REPORTS_RECORDED_PER_SESSION)).not.toContain(true);
  });

  it('still take the fatal error after a flood of non-fatal ones', () => {
    for (let i = 0; i < MAX_REPORTS_RECORDED_PER_SESSION; i += 1) {
      recordNonFatal(`flood ${i}`);
    }

    reports.recordErrorReport(new Error('the crash'), {
      source: 'global-handler',
      fatal: true,
    });

    expect(stored()[0]).toEqual(
      expect.objectContaining({ message: 'the crash', fatal: true })
    );
  });

  it('take nothing more once the fatal error is saved', () => {
    reports.recordErrorReport(new Error('the crash'), {
      source: 'global-handler',
      fatal: true,
    });

    expect(recordNonFatal('after the crash')).toBe(false);
    expect(stored()).toHaveLength(1);
  });

  it('are read back by the next launch, which starts recording afresh', () => {
    reports.recordErrorReport(new Error('the crash'), {
      source: 'global-handler',
      fatal: true,
    });
    const savedFile = fileSystem.writtenFiles.get(REPORTS_URI)!;
    jest.isolateModules(() => {
      fileSystem = require('expo-file-system');
      reports = require('../utils/errorReports');
    });
    fileSystem.writtenFiles.set(REPORTS_URI, savedFile);
    fileSystem.existingFiles.add(REPORTS_URI);

    expect(reports.readErrorReports()[0].message).toBe('the crash');
    expect(recordNonFatal('next launch')).toBe(true);
    expect(stored().map((r: { message: string }) => r.message)).toEqual([
      'next launch',
      'the crash',
    ]);
  });

  it('read as empty when the file is missing, corrupt or not a list', () => {
    expect(reports.readErrorReports()).toEqual([]);
    fileSystem.writtenFiles.set(REPORTS_URI, '{not json');
    fileSystem.existingFiles.add(REPORTS_URI);
    expect(reports.readErrorReports()).toEqual([]);
    fileSystem.writtenFiles.set(REPORTS_URI, '{"message":"x"}');
    expect(reports.readErrorReports()).toEqual([]);
  });

  it('drop entries that are not reports and keep the rest', () => {
    recordNonFatal('kept');
    const valid = stored();
    fileSystem.writtenFiles.set(
      REPORTS_URI,
      JSON.stringify([{ message: 'half a report' }, ...valid, 42])
    );

    expect(reports.readErrorReports().map((r) => r.message)).toEqual(['kept']);
  });

  it('report failure instead of throwing when the file cannot be written', () => {
    (fileSystem.File as jest.Mock).mockImplementation(() => ({
      exists: false,
      write: () => {
        throw new Error('disk full');
      },
    }));

    expect(() => recordNonFatal('lost')).not.toThrow();
    expect(recordNonFatal('lost')).toBe(false);
  });
});
