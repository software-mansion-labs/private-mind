import { useState } from 'react';
import { readErrorReports, type ErrorReport } from '../utils/errorReports';

export const useStoredErrorReports = (): ErrorReport[] => {
  const [reports] = useState(readErrorReports);
  return reports;
};
