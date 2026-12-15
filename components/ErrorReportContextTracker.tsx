import { useLayoutEffect } from 'react';
import { useSegments } from 'expo-router';
import { useLLMStore } from '../store/llmStore';
import {
  noteErrorReportModel,
  noteErrorReportRoute,
} from '../utils/errorReports';

const ErrorReportContextTracker = () => {
  const route = useSegments().join('/');
  const modelName = useLLMStore((state) => state.model?.modelName ?? null);

  useLayoutEffect(() => {
    noteErrorReportRoute(route || null);
  }, [route]);

  useLayoutEffect(() => {
    noteErrorReportModel(modelName);
  }, [modelName]);

  return null;
};

export default ErrorReportContextTracker;
