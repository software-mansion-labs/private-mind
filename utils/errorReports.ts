import { Platform } from 'react-native';
import * as Application from 'expo-application';
import { File, Paths } from 'expo-file-system';
import { z } from 'zod';
import {
  ERROR_REPORTS_FILE_NAME,
  MAX_ERROR_MESSAGE_LENGTH,
  MAX_ERROR_STACK_LENGTH,
  MAX_ERROR_STACK_LINES,
  MAX_REPORTS_RECORDED_PER_SESSION,
  MAX_STORED_ERROR_REPORTS,
} from '../constants/error-report';
import { currentAppVersion } from './appVersion';
import { toReportableError } from './reportableError';

const errorReportSchema = z.object({
  timestamp: z.string(),
  source: z.enum(['global-handler', 'screen-boundary']),
  fatal: z.boolean(),
  name: z.string(),
  message: z.string(),
  stack: z.string(),
  route: z.string().nullable(),
  modelName: z.string().nullable(),
  appVersion: z.string(),
  buildNumber: z.string(),
  platform: z.string(),
  osVersion: z.string(),
});

export type ErrorReport = z.infer<typeof errorReportSchema>;

export interface ErrorReportOrigin {
  source: ErrorReport['source'];
  fatal: boolean;
}

export interface ErrorReportContext {
  route: string | null;
  modelName: string | null;
  appVersion: string;
  buildNumber: string;
  platform: string;
  osVersion: string;
}

const screenContext: Pick<ErrorReportContext, 'route' | 'modelName'> = {
  route: null,
  modelName: null,
};

export const noteErrorReportRoute = (route: string | null): void => {
  screenContext.route = route;
};

export const noteErrorReportModel = (modelName: string | null): void => {
  screenContext.modelName = modelName;
};

const currentErrorReportContext = (): ErrorReportContext => ({
  ...screenContext,
  appVersion: currentAppVersion(),
  buildNumber: Application.nativeBuildVersion ?? 'unknown',
  platform: Platform.OS,
  osVersion: String(Platform.Version),
});

const trimStack = (stack: string | undefined): string =>
  (stack ?? '')
    .split('\n')
    .slice(0, MAX_ERROR_STACK_LINES)
    .join('\n')
    .slice(0, MAX_ERROR_STACK_LENGTH);

export const buildErrorReport = (
  error: Error,
  origin: ErrorReportOrigin,
  context: ErrorReportContext,
  now: Date
): ErrorReport => ({
  timestamp: now.toISOString(),
  source: origin.source,
  fatal: origin.fatal,
  name: error.name || 'Error',
  message: error.message.slice(0, MAX_ERROR_MESSAGE_LENGTH),
  stack: trimStack(error.stack),
  ...context,
});

export const withNewestReport = (
  reports: readonly ErrorReport[],
  report: ErrorReport
): ErrorReport[] => [report, ...reports].slice(0, MAX_STORED_ERROR_REPORTS);

export const parseErrorReports = (text: string): ErrorReport[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => errorReportSchema.safeParse(entry))
    .flatMap((result) => (result.success ? [result.data] : []))
    .slice(0, MAX_STORED_ERROR_REPORTS);
};

const errorReportsFile = (): File =>
  new File(Paths.document, ERROR_REPORTS_FILE_NAME);

export const readErrorReports = (): ErrorReport[] => {
  try {
    const file = errorReportsFile();
    if (!file.exists) return [];
    return parseErrorReports(file.textSync());
  } catch {
    return [];
  }
};

let reportsRecordedThisSession = 0;
let fatalRecordedThisSession = false;

const sessionHasRoomFor = (fatal: boolean): boolean => {
  if (fatalRecordedThisSession) return false;
  return fatal || reportsRecordedThisSession < MAX_REPORTS_RECORDED_PER_SESSION;
};

export const recordErrorReport = (
  thrown: unknown,
  origin: ErrorReportOrigin
): boolean => {
  try {
    if (!sessionHasRoomFor(origin.fatal)) return false;
    const report = buildErrorReport(
      toReportableError(thrown),
      origin,
      currentErrorReportContext(),
      new Date()
    );
    errorReportsFile().writeSync(
      JSON.stringify(withNewestReport(readErrorReports(), report))
    );
    reportsRecordedThisSession += 1;
    if (origin.fatal) fatalRecordedThisSession = true;
    return true;
  } catch {
    return false;
  }
};
