import React from 'react';
import { act, render } from '@testing-library/react-native';
import ErrorReportContextTracker from '../components/ErrorReportContextTracker';
import { useLLMStore } from '../store/llmStore';
import { readErrorReports, recordErrorReport } from '../utils/errorReports';
import type { Model } from '../database/modelRepository';
import { existingFiles, writtenFiles } from '../__mocks__/expo-file-system';

let mockSegments: string[] = [];
jest.mock('expo-router', () => ({
  useSegments: () => mockSegments,
}));

const recordAndRead = () => {
  writtenFiles.clear();
  existingFiles.clear();
  recordErrorReport(new Error('probe'), {
    source: 'global-handler',
    fatal: false,
  });
  return readErrorReports()[0];
};

describe('the error report context', () => {
  it('names the open route pattern and the loaded model, without chat ids', () => {
    mockSegments = ['(drawer)', 'chat', '[id]'];
    useLLMStore.setState({ model: { modelName: 'Gemma 3 1B' } as Model });

    render(<ErrorReportContextTracker />);

    expect(recordAndRead()).toEqual(
      expect.objectContaining({
        route: '(drawer)/chat/[id]',
        modelName: 'Gemma 3 1B',
      })
    );
  });

  it('follows a route change and an unloaded model', () => {
    mockSegments = ['(drawer)', 'chat', '[id]'];
    useLLMStore.setState({ model: { modelName: 'Gemma 3 1B' } as Model });
    const view = render(<ErrorReportContextTracker />);

    mockSegments = ['(modals)', 'settings'];
    act(() => useLLMStore.setState({ model: null }));
    view.rerender(<ErrorReportContextTracker />);

    expect(recordAndRead()).toEqual(
      expect.objectContaining({ route: '(modals)/settings', modelName: null })
    );
  });
});
