import type { ErrorUtils } from 'react-native';
import { recordErrorReport } from './errorReports';
import { toReportableError } from './reportableError';

type GlobalErrorHandler = ReturnType<ErrorUtils['getGlobalHandler']>;

let installed = false;
let handlingError = false;

const reportableOrOriginal = (thrown: unknown): unknown => {
  try {
    return toReportableError(thrown);
  } catch {
    return thrown;
  }
};

export const chainedGlobalErrorHandler =
  (previous: GlobalErrorHandler): GlobalErrorHandler =>
  (thrown, isFatal) => {
    if (handlingError) {
      previous(thrown, isFatal);
      return;
    }
    handlingError = true;
    const reportable = reportableOrOriginal(thrown);
    recordErrorReport(reportable, {
      source: 'global-handler',
      fatal: isFatal === true,
    });
    handlingError = false;
    previous(reportable, isFatal);
  };

const globalErrorUtils = (): ErrorUtils | undefined =>
  (globalThis as { ErrorUtils?: ErrorUtils }).ErrorUtils;

type HandlerSlot = Pick<ErrorUtils, 'getGlobalHandler' | 'setGlobalHandler'>;

export const installGlobalErrorHandler = (
  errorUtils: HandlerSlot | undefined = globalErrorUtils()
): void => {
  if (installed || !errorUtils) return;
  errorUtils.setGlobalHandler(
    chainedGlobalErrorHandler(errorUtils.getGlobalHandler())
  );
  installed = true;
};
