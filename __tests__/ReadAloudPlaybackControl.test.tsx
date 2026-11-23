import React from 'react';
import { StyleSheet } from 'react-native';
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
      chunkIndex: 0,
      totalChunks: 0,
      hasBuffered: false,
      pause: jest.fn(),
      resume: jest.fn(),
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
    chunkIndex: 0,
    totalChunks: 0,
    hasBuffered: false,
  });
  jest.clearAllMocks();
});

describe('ReadAloudPlaybackControl', () => {
  it('is hidden and takes no touches when nothing is being read', () => {
    renderControl();
    expect(screen.queryByLabelText('Pause reading')).toBeNull();
    expect(shell().props.pointerEvents).toBe('none');
  });

  it('is hidden while a message of another chat is being read', () => {
    setStore({ messageId: 99, phase: 'speaking' });
    renderControl();
    expect(screen.queryByLabelText('Pause reading')).toBeNull();
    expect(shell().props.pointerEvents).toBe('none');
  });

  it('is hidden for a voice preview from Settings', () => {
    setStore({ messageId: READ_ALOUD_PREVIEW_SLOT, phase: 'speaking' });
    renderControl();
    expect(screen.queryByLabelText('Pause reading')).toBeNull();
  });

  it('offers pause and stop while speaking', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.getByLabelText('Pause reading')).toBeTruthy();
    expect(screen.getByLabelText('Stop reading')).toBeTruthy();
    expect(shell().props.pointerEvents).toBe('box-none');
  });

  it('offers resume while paused', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    expect(screen.getByLabelText('Resume reading')).toBeTruthy();
    expect(screen.queryByLabelText('Pause reading')).toBeNull();
  });

  it('shows the download percentage while downloading', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.42 });
    renderControl();
    expect(screen.getByText('42%')).toBeTruthy();
    expect(screen.getByLabelText('Stop reading')).toBeTruthy();
  });

  it('does not offer pause while preparing', () => {
    setStore({ messageId: 5, phase: 'preparing' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Preparing to read aloud'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(useReadAloudStore.getState().resume).not.toHaveBeenCalled();
  });

  it('shows a spinner and the label while buffering, without offering pause', () => {
    setStore({ messageId: 5, phase: 'buffering' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Preparing more speech'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Pause reading')).toBeNull();
    expect(screen.getByLabelText('Stop reading')).toBeTruthy();
  });

  it('stops while buffering', () => {
    setStore({ messageId: 5, phase: 'buffering' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Stop reading'));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
  });

  it('shows the chunk count only after a buffering episode with several chunks', () => {
    setStore({
      messageId: 5,
      phase: 'speaking',
      chunkIndex: 1,
      totalChunks: 5,
      hasBuffered: false,
    });
    renderControl();
    expect(screen.queryByText('2/5')).toBeNull();

    act(() => setStore({ hasBuffered: true }));
    expect(screen.getByText('2/5')).toBeTruthy();

    act(() => setStore({ totalChunks: 1 }));
    expect(screen.queryByText('2/1')).toBeNull();
  });

  it('shows the chunk count next to the spinner while buffering', () => {
    setStore({
      messageId: 5,
      phase: 'buffering',
      chunkIndex: 1,
      totalChunks: 5,
      hasBuffered: true,
    });
    renderControl();
    expect(screen.getByText('2/5')).toBeTruthy();
  });

  it('pauses when the pause button is pressed', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Pause reading'));
    expect(useReadAloudStore.getState().pause).toHaveBeenCalledTimes(1);
  });

  it('resumes when the resume button is pressed', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Resume reading'));
    expect(useReadAloudStore.getState().resume).toHaveBeenCalledTimes(1);
  });

  it('stops when the close button is pressed', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl('bottom');
    fireEvent.press(screen.getByLabelText('Stop reading'));
    expect(useReadAloudStore.getState().stop).toHaveBeenCalledTimes(1);
  });

  it('makes the pause segment larger than the close segment', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    const toggle = StyleSheet.flatten(
      screen.getByTestId('read-aloud-control-toggle').props.style
    );
    const close = StyleSheet.flatten(
      screen.getByTestId('read-aloud-control-stop').props.style
    );
    expect(toggle).toMatchObject({ minWidth: 56, height: 56 });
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
});
