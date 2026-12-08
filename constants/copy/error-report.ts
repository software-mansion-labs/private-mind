import type { ErrorReport } from '../../utils/errorReports';

export const COPY_ERROR_REPORT_ROW_LABEL = 'Copy error report';
export const COPY_ERROR_REPORT_ROW_HINT =
  'Copies details of the last errors, saved only on this phone, so you can paste them into feedback';
export const ERROR_REPORT_COPIED_TOAST = 'Error report copied to clipboard';
export const ERROR_REPORT_COPY_FAILED_TOAST = 'Could not copy the error report';

export const SCREEN_ERROR_TITLE = 'Something went wrong';
export const SCREEN_ERROR_BODY =
  'This screen ran into an error. Its details stay on this phone; you can copy them from Settings to send with feedback.';
export const SCREEN_ERROR_RETRY_LABEL = 'Try again';

const ERROR_REPORT_HEADING = 'Private Mind error report';
const ERROR_REPORT_SEPARATOR = '---';

const SOURCE_LABELS: Record<ErrorReport['source'], string> = {
  'global-handler': 'unhandled error',
  'screen-boundary': 'screen error',
};

const errorReportSection = (report: ErrorReport): string =>
  [
    `${report.name}: ${report.message}`,
    `Time: ${report.timestamp}`,
    `Kind: ${SOURCE_LABELS[report.source]}${report.fatal ? ' (app closed)' : ''}`,
    `App: ${report.appVersion} (${report.buildNumber})`,
    `System: ${report.platform} ${report.osVersion}`,
    `Screen: ${report.route ?? 'unknown'}`,
    `Model: ${report.modelName ?? 'none'}`,
    'Stack:',
    report.stack,
  ].join('\n');

export const errorReportText = (reports: readonly ErrorReport[]): string =>
  [
    ERROR_REPORT_HEADING,
    ...reports.flatMap((report) => [
      ERROR_REPORT_SEPARATOR,
      errorReportSection(report),
    ]),
  ].join('\n');
