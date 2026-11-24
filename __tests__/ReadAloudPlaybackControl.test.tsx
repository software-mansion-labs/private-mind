import React from 'react';
import {
  AccessibilityInfo,
  Dimensions,
  Platform,
  StyleSheet,
} from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudPlaybackControl from '../components/chat-screen/ReadAloudPlaybackControl';
import { useReadAloudStore } from '../store/readAloudStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../constants/read-aloud';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useReadAloudStore: create(() => ({
      messageId: null,
      phase: 'idle',
      downloadProgress: 0,
      synthesisProgress: 0,
      getPlaybackFraction: jest.fn(() => 0),
      pause: jest.fn(),
      resume: jest.fn(),
      replay: jest.fn(),
      stop: jest.fn(),
      dismiss: jest.fn(),
    })),
  };
});

const MESSAGE_IDS = [4, 5, 6];

const setStore = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

const renderControl = () =>
  render(<ReadAloudPlaybackControl messageIds={MESSAGE_IDS} offset={80} />);

const shell = () => screen.getByTestId('read-aloud-control-shell');

const queryShell = () =>
  screen.queryByTestId('read-aloud-control-shell', {
    includeHiddenElements: true,
  });

beforeEach(() => {
  setStore({
    messageId: null,
    phase: 'idle',
    downloadProgress: 0,
    synthesisProgress: 0,
  });
  jest.clearAllMocks();
});

describe('ReadAloudPlaybackControl', () => {
  it('is not mounted when nothing is being read', () => {
    renderControl();
    expect(queryShell()).toBeNull();
    expect(screen.queryByLabelText('Pause')).toBeNull();
  });

  it('is not mounted while a message of another chat is being read', () => {
    setStore({ messageId: 99, phase: 'speaking' });
    renderControl();
    expect(queryShell()).toBeNull();
  });

  it('unmounts once the exit animation completes so no stale buttons stay reachable', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.getByLabelText('Pause')).toBeTruthy();
    act(() => setStore({ messageId: null, phase: 'idle' }));
    expect(queryShell()).toBeNull();
    expect(
      screen.queryByLabelText('Pause', { includeHiddenElements: true })
    ).toBeNull();
    expect(
      screen.queryByLabelText('Stop', { includeHiddenElements: true })
    ).toBeNull();
  });

  it('mounts again when reading starts after having been hidden', () => {
    renderControl();
    act(() => setStore({ messageId: 5, phase: 'speaking' }));
    expect(screen.getByLabelText('Pause')).toBeTruthy();
  });

  it('is hidden for a voice preview from Settings', () => {
    setStore({ messageId: READ_ALOUD_PREVIEW_SLOT, phase: 'speaking' });
    renderControl();
    expect(screen.queryByLabelText('Pause')).toBeNull();
  });

  it('offers pause and stop while speaking', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.getByLabelText('Pause')).toBeTruthy();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
    expect(shell().props.pointerEvents).toBe('box-none');
  });

  it('offers resume while paused', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    expect(screen.getByLabelText('Resume')).toBeTruthy();
    expect(screen.queryByLabelText('Pause')).toBeNull();
  });

  it('shows the download percentage with the speaker and a spinner while downloading', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.42 });
    renderControl();
    expect(screen.getByText('Downloading voice 42%')).toBeTruthy();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Downloading voice'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
  });

  it('says it is getting ready while the model loads, without offering pause', () => {
    setStore({ messageId: 5, phase: 'preparing' });
    renderControl();
    expect(screen.getByText('Getting ready…')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Getting ready'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(useReadAloudStore.getState().resume).not.toHaveBeenCalled();
  });

  it('shows how much of the text is prepared while preparing audio', () => {
    setStore({ messageId: 5, phase: 'synthesizing', synthesisProgress: 0.4 });
    renderControl();
    expect(screen.getByText('Preparing audio 40%')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Preparing audio'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('read-aloud-control-progress').props.style
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: '40%' })])
    );
  });

  it('does not show 100% before the preparation is done', () => {
    setStore({ messageId: 5, phase: 'synthesizing', synthesisProgress: 0.999 });
    renderControl();
    expect(screen.getByText('Preparing audio 99%')).toBeTruthy();
  });

  it('says reading while speaking and follows the playback position', () => {
    (
      useReadAloudStore.getState().getPlaybackFraction as jest.Mock
    ).mockReturnValue(0.25);
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.getByText('Playing')).toBeTruthy();
    expect(
      screen.getByTestId('read-aloud-control-progress').props.style
    ).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: '25%' })])
    );
  });

  it('says it is preparing more and does not offer pause while buffering', () => {
    setStore({ messageId: 5, phase: 'buffering' });
    renderControl();
    expect(screen.getByText('Preparing more…')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Preparing more speech'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Pause')).toBeNull();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
  });

  it('says paused while paused', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    expect(screen.getByText('Paused')).toBeTruthy();
  });

  it('offers to listen again once finished and replays on press', () => {
    setStore({ messageId: 5, phase: 'finished' });
    renderControl();
    expect(screen.getByText('Listen again')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Listen again'));
    expect(useReadAloudStore.getState().replay).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('read-aloud-control-progress')).toBeNull();
  });

  it('labels the close button Close once finished and dismisses on press', () => {
    setStore({ messageId: 5, phase: 'finished' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Close'));
    expect(useReadAloudStore.getState().dismiss).toHaveBeenCalledTimes(1);
  });

  it('exposes the status text as the value of the main action', () => {
    setStore({ messageId: 5, phase: 'synthesizing', synthesisProgress: 0.5 });
    renderControl();
    expect(
      screen.getByTestId('read-aloud-control-toggle').props.accessibilityValue
    ).toEqual({ text: 'Preparing audio 50%' });
  });

  it('never shows a chunk counter', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.queryByText(/^\d+\/\d+$/)).toBeNull();
  });

  it('keeps the status on one line and the pill within the screen width', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 1 });
    renderControl();
    expect(
      screen.getByTestId('read-aloud-control-status').props.numberOfLines
    ).toBe(1);
    expect(StyleSheet.flatten(shell().props.style).maxWidth).toBe(
      Dimensions.get('window').width - 32
    );
  });

  it('stops while buffering', () => {
    setStore({ messageId: 5, phase: 'buffering' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Stop'));
    expect(useReadAloudStore.getState().dismiss).toHaveBeenCalledTimes(1);
  });

  it('pauses when the pause button is pressed', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Pause'));
    expect(useReadAloudStore.getState().pause).toHaveBeenCalledTimes(1);
  });

  it('resumes when the resume button is pressed', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Resume'));
    expect(useReadAloudStore.getState().resume).toHaveBeenCalledTimes(1);
  });

  it('stops when the close button is pressed', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Stop'));
    expect(useReadAloudStore.getState().dismiss).toHaveBeenCalledTimes(1);
  });

  it('gives the main area the full pill height and the close segment a narrower width', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    const toggle = StyleSheet.flatten(
      screen.getByTestId('read-aloud-control-toggle').props.style
    );
    const close = StyleSheet.flatten(
      screen.getByTestId('read-aloud-control-stop').props.style
    );
    expect(toggle).toMatchObject({ height: 56, flexDirection: 'row' });
    expect(close).toMatchObject({ minWidth: 44, height: 56 });
    expect(StyleSheet.flatten(shell().props.style)).toMatchObject({
      height: 56,
    });
  });

  it('anchors to the top edge at the given offset', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(StyleSheet.flatten(shell().props.style)).toMatchObject({ top: 80 });
  });

  it('lets the pill and the status shrink so the text truncates on narrow screens', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.5 });
    renderControl();
    const status = screen.getByTestId('read-aloud-control-status');
    expect(status.props.numberOfLines).toBe(1);
    expect(status.props.maxFontSizeMultiplier).toBe(1.5);
    expect(StyleSheet.flatten(status.props.style)).toMatchObject({
      flexShrink: 1,
      minWidth: 0,
    });
    expect(
      StyleSheet.flatten(
        screen.getByTestId('read-aloud-control-toggle').props.style
      )
    ).toMatchObject({ flexShrink: 1, minWidth: 0 });
    expect(
      StyleSheet.flatten(
        screen.getByTestId('read-aloud-control-pill').props.style
      )
    ).toMatchObject({ flexShrink: 1, minWidth: 0, maxWidth: '100%' });
    expect(
      StyleSheet.flatten(
        screen.getByTestId('read-aloud-control-stop').props.style
      )
    ).toMatchObject({ flexShrink: 0 });
  });

  describe('screen reader', () => {
    const originalOS = Platform.OS;
    let announce: jest.SpyInstance;

    beforeEach(() => {
      announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {});
    });

    afterEach(() => {
      Platform.OS = originalOS;
      announce.mockRestore();
    });

    it('marks the status as a polite live region', () => {
      setStore({ messageId: 5, phase: 'speaking' });
      renderControl();
      expect(
        screen.getByTestId('read-aloud-control-status').props
          .accessibilityLiveRegion
      ).toBe('polite');
    });

    it('announces each phase change on iOS but not percent ticks', () => {
      Platform.OS = 'ios';
      setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.1 });
      renderControl();
      expect(announce).toHaveBeenLastCalledWith('Downloading voice');
      announce.mockClear();
      act(() => setStore({ downloadProgress: 0.2 }));
      act(() => setStore({ downloadProgress: 0.3 }));
      expect(announce).not.toHaveBeenCalled();
      act(() => setStore({ phase: 'speaking' }));
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenLastCalledWith('Playing');
    });

    it('does not announce on Android, where the live region speaks', () => {
      Platform.OS = 'android';
      setStore({ messageId: 5, phase: 'speaking' });
      renderControl();
      expect(announce).not.toHaveBeenCalled();
    });

    it('does not announce while hidden', () => {
      Platform.OS = 'ios';
      renderControl();
      act(() => setStore({ messageId: 99, phase: 'speaking' }));
      expect(announce).not.toHaveBeenCalled();
    });
  });

  describe('pressing the status text', () => {
    it.each([
      ['speaking', 'pause'],
      ['paused', 'resume'],
      ['finished', 'replay'],
    ])('runs the main action while %s', (phase, action) => {
      setStore({ messageId: 5, phase });
      renderControl();
      fireEvent.press(screen.getByTestId('read-aloud-control-status'));
      const state = useReadAloudStore.getState() as unknown as Record<
        string,
        jest.Mock
      >;
      expect(state[action]).toHaveBeenCalledTimes(1);
      expect(state.dismiss).not.toHaveBeenCalled();
    });

    it.each(['downloading', 'preparing', 'synthesizing', 'buffering'])(
      'does nothing while %s',
      (phase) => {
        setStore({ messageId: 5, phase });
        renderControl();
        fireEvent.press(screen.getByTestId('read-aloud-control-status'));
        const state = useReadAloudStore.getState() as unknown as Record<
          string,
          jest.Mock
        >;
        expect(state.pause).not.toHaveBeenCalled();
        expect(state.resume).not.toHaveBeenCalled();
        expect(state.replay).not.toHaveBeenCalled();
        expect(state.dismiss).not.toHaveBeenCalled();
      }
    );

    it('keeps one button for the main action and a separate close button', () => {
      setStore({ messageId: 5, phase: 'finished' });
      renderControl();
      expect(screen.getAllByRole('button')).toHaveLength(2);
      fireEvent.press(screen.getByLabelText('Close'));
      expect(useReadAloudStore.getState().dismiss).toHaveBeenCalledTimes(1);
      expect(useReadAloudStore.getState().replay).not.toHaveBeenCalled();
    });
  });
});
