import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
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
    })),
  };
});

const MESSAGE_IDS = [4, 5, 6];

const setStore = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

const renderControl = (placement: 'top' | 'bottom' = 'top') =>
  render(
    <ReadAloudPlaybackControl
      messageIds={MESSAGE_IDS}
      placement={placement}
      offset={80}
    />
  );

const shell = () =>
  screen.getByTestId('read-aloud-control-shell', {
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
  it('is hidden and takes no touches when nothing is being read', () => {
    renderControl();
    expect(screen.queryByLabelText('Pause')).toBeNull();
    expect(shell().props.pointerEvents).toBe('none');
  });

  it('is hidden while a message of another chat is being read', () => {
    setStore({ messageId: 99, phase: 'speaking' });
    renderControl();
    expect(screen.queryByLabelText('Pause')).toBeNull();
    expect(shell().props.pointerEvents).toBe('none');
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

  it('labels the close button Close once finished and stops on press', () => {
    setStore({ messageId: 5, phase: 'finished' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Close'));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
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
    expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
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
    renderControl('bottom');
    fireEvent.press(screen.getByLabelText('Stop'));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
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

  it('anchors to the top or the bottom edge by placement', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    const view = renderControl('top');
    expect(StyleSheet.flatten(shell().props.style)).toMatchObject({ top: 80 });
    view.rerender(
      <ReadAloudPlaybackControl
        messageIds={MESSAGE_IDS}
        placement="bottom"
        offset={80}
      />
    );
    expect(StyleSheet.flatten(shell().props.style)).toMatchObject({
      bottom: 80,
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
      expect(state.stop).not.toHaveBeenCalled();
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
        expect(state.stop).not.toHaveBeenCalled();
      }
    );

    it('keeps one button for the main action and a separate close button', () => {
      setStore({ messageId: 5, phase: 'finished' });
      renderControl();
      expect(screen.getAllByRole('button')).toHaveLength(2);
      fireEvent.press(screen.getByLabelText('Close'));
      expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
      expect(useReadAloudStore.getState().replay).not.toHaveBeenCalled();
    });
  });
});
