import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudDownloadSheet from '../components/bottomSheets/ReadAloudDownloadSheet';
import { useReadAloudStore } from '../store/readAloudStore';
import type { ReadAloudPlan } from '../utils/read-aloud/readAloudPlan';

const mockPresent = jest.fn();
const mockDismiss = jest.fn();

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('../components/bottomSheets/BackDismissibleSheetModal', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return ReactActual.forwardRef(
    (
      {
        children,
        onDismiss,
      }: { children: React.ReactNode; onDismiss?: () => void },
      ref: React.Ref<unknown>
    ) => {
      ReactActual.useImperativeHandle(ref, () => ({
        present: mockPresent,
        dismiss: () => {
          mockDismiss();
          onDismiss?.();
        },
      }));
      return <View>{children}</View>;
    }
  );
});

jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  return { BottomSheetView: View, BottomSheetScrollView: View };
});

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  readAloudDownloadBytes: () => 400_000_000,
  formatReadAloudSize: () => '400 MB',
}));

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useReadAloudStore: create(
      (set: (state: Record<string, unknown>) => void) => ({
        messageId: null,
        phase: 'idle',
        downloadProgress: 0,
        downloadPrompt: null,
        toggle: jest.fn((messageId: number) =>
          set({ messageId, phase: 'preparing' })
        ),
        closeDownloadPrompt: jest.fn(() => set({ downloadPrompt: null })),
      })
    ),
  };
});

const PLAN: ReadAloudPlan = {
  text: 'Hello there.',
  language: 'en',
  voice: 'en_female_narrator',
};

const setStore = (state: Record<string, unknown>) =>
  act(() => useReadAloudStore.setState(state as never));

const askFor = (messageId: number) =>
  setStore({ downloadPrompt: { messageId, plan: PLAN } });

const pressDownloadAndStart = () =>
  fireEvent.press(screen.getByText('Download'));

beforeEach(() => {
  jest.clearAllMocks();
  useReadAloudStore.setState({
    messageId: null,
    phase: 'idle',
    downloadProgress: 0,
    downloadPrompt: null,
  } as never);
});

describe('ReadAloudDownloadSheet', () => {
  it('opens when an answer asks to download the voice and says how big it is', () => {
    render(<ReadAloudDownloadSheet />);
    expect(mockPresent).not.toHaveBeenCalled();
    askFor(5);
    expect(mockPresent).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Download read-aloud voice')).toBeTruthy();
    expect(screen.getByText(/~400 MB/)).toBeTruthy();
  });

  it('names the language of the voice it is about to download, and keeps it while downloading', () => {
    render(<ReadAloudDownloadSheet />);
    setStore({
      downloadPrompt: { messageId: 5, plan: { ...PLAN, language: 'pl' } },
    });
    expect(screen.getByText('Language: Polski')).toBeTruthy();
    pressDownloadAndStart();
    setStore({ phase: 'downloading', downloadProgress: 0.1 });
    expect(screen.getByText('Language: Polski')).toBeTruthy();
  });

  it('downloads and reads the answer that asked when Download is pressed', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    fireEvent.press(screen.getByText('Download'));
    expect(useReadAloudStore.getState().toggle).toHaveBeenCalledWith(5, PLAN);
  });

  it('shows the download progress in place of the buttons', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    setStore({ phase: 'downloading', downloadProgress: 0.42 });
    expect(screen.getByText('42%')).toBeTruthy();
    expect(screen.queryByText('Download')).toBeNull();
    expect(screen.getByText(/download keeps going/)).toBeTruthy();
    expect(mockDismiss).not.toHaveBeenCalled();
  });

  it('closes once the download is done so the answer plays in the pill', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    setStore({ phase: 'downloading', downloadProgress: 0.9 });
    setStore({ phase: 'preparing' });
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(useReadAloudStore.getState().downloadPrompt).toBeNull();
  });

  it('closes when the reading stops before the download finishes', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    setStore({ phase: 'downloading', downloadProgress: 0.3 });
    setStore({ messageId: null, phase: 'idle' });
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('closes when the reading could not start', () => {
    (useReadAloudStore.getState().toggle as jest.Mock).mockImplementationOnce(
      () => {}
    );
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('stays open while the reading gets ready to download', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    expect(mockDismiss).not.toHaveBeenCalled();
    expect(screen.getByText('Starting…')).toBeTruthy();
  });

  it('closes without downloading when Cancel is pressed', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    fireEvent.press(screen.getByText('Cancel'));
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(useReadAloudStore.getState().toggle).not.toHaveBeenCalled();
    expect(useReadAloudStore.getState().downloadPrompt).toBeNull();
  });

  it('asks again from the start the next time it opens', () => {
    render(<ReadAloudDownloadSheet />);
    askFor(5);
    pressDownloadAndStart();
    setStore({ phase: 'downloading', downloadProgress: 0.3 });
    setStore({ messageId: null, phase: 'idle' });
    askFor(6);
    expect(screen.getByText('Download')).toBeTruthy();
  });
});
