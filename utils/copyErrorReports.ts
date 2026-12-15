import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import {
  ERROR_REPORT_COPIED_TOAST,
  ERROR_REPORT_COPY_FAILED_TOAST,
  errorReportText,
} from '../constants/copy/error-report';
import type { ErrorReport } from './errorReports';

export const copyErrorReports = async (
  reports: readonly ErrorReport[]
): Promise<void> => {
  try {
    await Clipboard.setStringAsync(errorReportText(reports));
    Toast.show({ type: 'defaultToast', text1: ERROR_REPORT_COPIED_TOAST });
  } catch (error) {
    console.warn('Copying the error report failed', error);
    Toast.show({ type: 'defaultToast', text1: ERROR_REPORT_COPY_FAILED_TOAST });
  }
};
