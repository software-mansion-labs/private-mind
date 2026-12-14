import React from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Dimensions,
  Platform,
  StyleSheet,
} from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import ReadAloudPlaybackControl from '../components/chat-screen/ReadAloudPlaybackControl';
import { Glass } from '../components/Glass';
import PillSpeaker from '../components/chat-screen/read-aloud-pill/PillSpeaker';
import { useReadAloudStore } from '../store/readAloudStore';
import {
  READ_ALOUD_PLAYBACK_POLL_MS,
  READ_ALOUD_LIVE_SLOT,
  READ_ALOUD_PREVIEW_SLOT,
} from '../constants/read-aloud';
import { lightTheme } from '../styles/colors';
import { fontFamily, fontSizes } from '../styles/fontStyles';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: jest.fn(() => false),
}));

jest.mock('../components/chat-screen/read-aloud-pill/PillGlowRing', () => {
  const { View } = jest.requireActual('react-native');
  return (props: Record<string, unknown>) => (
    <View testID="read-aloud-control-glow-ring" {...props} />
  );
});

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useReadAloudStore: create(() => ({
      messageId: null,
      phase: 'idle',
      downloadProgress: 0,
      synthesisProgress: 0,
      totalSeconds: null,
      getPlaybackFraction: jest.fn(() => 0),
      getElapsedSeconds: jest.fn(() => 0),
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

const playAt = (fraction: number) =>
  (
    useReadAloudStore.getState().getPlaybackFraction as jest.Mock
  ).mockReturnValue(fraction);

const fill = () =>
  StyleSheet.flatten(screen.getByTestId('read-aloud-control-fill').props.style);

const toggleValue = () =>
  screen.getByTestId('read-aloud-control-toggle').props.accessibilityValue;

const glowRing = () => screen.getByTestId('read-aloud-control-glow-ring');

const speakerWaves = () => screen.UNSAFE_getByType(PillSpeaker).props.waves;

const status = () => screen.getByTestId('read-aloud-control-status');
const statusDetail = () =>
  screen.getByTestId('read-aloud-control-status-detail');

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
    totalSeconds: null,
  });
  jest.clearAllMocks();
  playAt(0);
  (useReducedMotion as jest.Mock).mockReturnValue(false);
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

  it('paints an opaque surface inside its glass so no answer text shows through', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    const backing = within(
      screen.getByTestId('read-aloud-control-pill')
    ).getByTestId('read-aloud-control-backing');
    const { backgroundColor } = StyleSheet.flatten(backing.props.style);
    expect(backgroundColor).toBe(lightTheme.bg.popover);
    expect(backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it.each([
    ['downloading', 'loading'],
    ['preparing', 'loading'],
    ['synthesizing', 'loading'],
    ['buffering', 'loading'],
    ['speaking', 'playing'],
    ['paused', 'paused'],
    ['finished', 'finished'],
  ])('runs the glow ring as %s → %s', (phase, mode) => {
    setStore({ messageId: 5, phase });
    renderControl();
    expect(glowRing().props.mode).toBe(mode);
  });

  it('lets the glow ring emit the speaker waves while speaking', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(speakerWaves()).toBe('still');
    act(() => glowRing().props.onReady());
    expect(speakerWaves()).toBe('emitted');
  });

  it('keeps the speaker waves drawn when the glow ring cannot start', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(speakerWaves()).toBe('still');
  });

  it('keeps the speaker waves drawn while speaking when motion is reduced', () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    act(() => glowRing().props.onReady());
    expect(speakerWaves()).toBe('still');
  });

  it('dims the speaker waves while paused', () => {
    setStore({ messageId: 5, phase: 'paused' });
    renderControl();
    act(() => glowRing().props.onReady());
    expect(speakerWaves()).toBe('resting');
  });

  it.each(['downloading', 'preparing', 'finished'])(
    'shows the whole speaker icon while %s',
    (phase) => {
      setStore({ messageId: 5, phase });
      renderControl();
      act(() => glowRing().props.onReady());
      expect(speakerWaves()).toBe('still');
    }
  );

  it('sizes the glow ring canvas for the widest pill the screen allows', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(glowRing().props.maxPillWidth).toBe(
      Dimensions.get('window').width - 32
    );
  });

  it('draws the pill without the liquid glass material, whose backdrop can go stale on iPhone', () => {
    setStore({ messageId: 5, phase: 'speaking' });
    renderControl();
    expect(screen.UNSAFE_getByType(Glass).props.active).toBe(false);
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

  it('offers pause and stop while an answer is read as it is being written', () => {
    setStore({ messageId: READ_ALOUD_LIVE_SLOT, phase: 'speaking' });
    renderControl();
    expect(screen.getByLabelText('Pause')).toBeTruthy();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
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

  it('shows how much of the voice has downloaded and fills the pill up to it', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.42 });
    renderControl();
    expect(status().props.children).toBe('Downloading…');
    expect(statusDetail().props.children).toBe('42%');
    expect(fill().width).toBe('42%');
    expect(toggleValue()).toEqual({ text: 'Downloading voice, 42%' });
  });

  it('says it is downloading without a percentage before the first bytes arrive', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0 });
    renderControl();
    expect(status().props.children).toBe('Downloading…');
    expect(screen.queryByTestId('read-aloud-control-status-detail')).toBeNull();
    expect(fill().width).toBe('0%');
    expect(toggleValue()).toEqual({ text: 'Downloading voice' });
  });

  it('keeps the pill width steady while the download percentage ticks', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.42 });
    renderControl();
    const measured = screen.getByText('00%', { includeHiddenElements: true });
    expect(measured).toBeTruthy();
  });

  it.each(['preparing', 'synthesizing'])(
    'says it is preparing without a percentage or animation while %s',
    (phase) => {
      setStore({
        messageId: 5,
        phase,
        downloadProgress: 0.42,
        synthesisProgress: 0.4,
      });
      renderControl();
      expect(status().props.children).toBe('Preparing…');
      expect(screen.queryByText(/%/)).toBeNull();
      expect(screen.queryByTestId('read-aloud-control-sweep')).toBeNull();
      expect(fill().width).toBe('0%');
      expect(toggleValue()).toEqual({ text: 'Preparing' });
    }
  );

  it('does not offer pause or resume while preparing', () => {
    setStore({ messageId: 5, phase: 'downloading', downloadProgress: 0.42 });
    renderControl();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Downloading voice'));
    act(() => setStore({ phase: 'preparing' }));
    fireEvent.press(screen.getByLabelText('Getting ready'));
    act(() => setStore({ phase: 'synthesizing' }));
    fireEvent.press(screen.getByLabelText('Preparing audio'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(useReadAloudStore.getState().resume).not.toHaveBeenCalled();
  });

  it('shows a still tint instead of the sweep when motion is reduced', () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    setStore({ messageId: 5, phase: 'buffering', totalSeconds: 48 });
    renderControl();
    expect(screen.queryByTestId('read-aloud-control-sweep')).toBeNull();
    expect(screen.getByTestId('read-aloud-control-still-tint')).toBeTruthy();
  });

  it('shows the elapsed time in the status type while speaking and fills the pill up to the playback position', () => {
    playAt(0.25);
    setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
    renderControl();
    expect(status().props.children).toBe('0:12');
    expect(StyleSheet.flatten(status().props.style)).toMatchObject({
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      fontVariant: ['tabular-nums'],
    });
    expect(fill()).toMatchObject({
      width: '25%',
      backgroundColor: lightTheme.bg.progressFill,
    });
    expect(screen.queryByTestId('read-aloud-control-sweep')).toBeNull();
  });

  it('sizes the clock by its widest digits so the pill keeps its width while seconds tick', () => {
    playAt(0.4);
    setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
    renderControl();
    expect(status().props.children).toBe('0:19');
    expect(
      screen.getByText('0:00', { includeHiddenElements: true })
    ).toBeTruthy();
  });

  it('shows the generating animation instead of a spinner while preparing', () => {
    setStore({ messageId: 5, phase: 'preparing' });
    renderControl();
    expect(screen.getByTestId('read-aloud-control-preparing')).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it('formats minutes and seconds past the first minute', () => {
    playAt(0.5);
    setStore({ messageId: 5, phase: 'speaking', totalSeconds: 130 });
    renderControl();
    expect(status().props.children).toBe('1:05');
  });

  it('shows 0:00 while the total length is unknown', () => {
    playAt(0.5);
    setStore({ messageId: 5, phase: 'speaking', totalSeconds: null });
    renderControl();
    expect(status().props.children).toBe('0:00');
    expect(toggleValue()).toEqual({ text: 'Playing, 0:00' });
  });

  it('follows the playback position as it advances', () => {
    jest.useFakeTimers();
    try {
      playAt(0.25);
      setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
      renderControl();
      playAt(0.5);
      act(() => jest.advanceTimersByTime(READ_ALOUD_PLAYBACK_POLL_MS));
      expect(status().props.children).toBe('0:24');
      expect(fill()).toMatchObject({ width: '50%' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('slides the fill in once a live answer finishes and its length is known', () => {
    jest.useFakeTimers();
    try {
      playAt(0);
      setStore({ messageId: 5, phase: 'speaking', totalSeconds: null });
      renderControl();
      expect(fill().width).toBe('0%');
      playAt(0.4);
      act(() => setStore({ totalSeconds: 48 }));
      act(() => jest.advanceTimersByTime(READ_ALOUD_PLAYBACK_POLL_MS));
      expect(fill()).toMatchObject({
        width: '40%',
        transitionProperty: 'width',
        transitionTimingFunction: 'ease-out',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('glides the fill between position readings instead of stepping', () => {
    jest.useFakeTimers();
    try {
      playAt(0.5);
      setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
      renderControl();
      playAt(0.52);
      act(() => jest.advanceTimersByTime(READ_ALOUD_PLAYBACK_POLL_MS));
      expect(fill()).toMatchObject({
        width: '52%',
        transitionDuration: READ_ALOUD_PLAYBACK_POLL_MS,
        transitionTimingFunction: 'linear',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('moves the fill without animation when motion is reduced', () => {
    (useReducedMotion as jest.Mock).mockReturnValue(true);
    jest.useFakeTimers();
    try {
      playAt(0);
      setStore({ messageId: 5, phase: 'speaking', totalSeconds: null });
      renderControl();
      playAt(0.4);
      act(() => setStore({ totalSeconds: 48 }));
      act(() => jest.advanceTimersByTime(READ_ALOUD_PLAYBACK_POLL_MS));
      expect(fill()).toMatchObject({
        width: '40%',
        transitionProperty: 'none',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps the elapsed time and the fill and sweeps over them while buffering', () => {
    playAt(0.5);
    setStore({ messageId: 5, phase: 'buffering', totalSeconds: 48 });
    renderControl();
    expect(status().props.children).toBe('0:24');
    expect(fill()).toMatchObject({ width: '50%' });
    expect(screen.getByTestId('read-aloud-control-sweep')).toBeTruthy();
    expect(toggleValue()).toEqual({ text: 'Preparing more, 0:24 of 0:48' });
  });

  it('does not offer pause while buffering', () => {
    setStore({ messageId: 5, phase: 'buffering' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Preparing more speech'));
    expect(useReadAloudStore.getState().pause).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Pause')).toBeNull();
    expect(screen.getByLabelText('Stop')).toBeTruthy();
  });

  it('keeps the elapsed time and turns the fill neutral while paused', () => {
    playAt(0.75);
    setStore({ messageId: 5, phase: 'paused', totalSeconds: 48 });
    renderControl();
    expect(status().props.children).toBe('0:36');
    expect(fill()).toMatchObject({
      width: '75%',
      backgroundColor: lightTheme.bg.progressFillPaused,
    });
    expect(screen.queryByTestId('read-aloud-control-sweep')).toBeNull();
  });

  it('offers to play again once finished, with a full faded fill, and replays on press', () => {
    setStore({ messageId: 5, phase: 'finished', totalSeconds: 48 });
    renderControl();
    expect(status().props.children).toBe('Play again');
    expect(fill()).toMatchObject({
      width: '100%',
      backgroundColor: lightTheme.bg.progressFill,
      opacity: 0.5,
    });
    fireEvent.press(screen.getByLabelText('Play again'));
    expect(useReadAloudStore.getState().replay).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Listen again')).toBeNull();
  });

  it('fills the pill inside its rounded shape instead of drawing a line under it', () => {
    playAt(0.25);
    setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
    renderControl();
    expect(screen.queryByTestId('read-aloud-control-progress')).toBeNull();
    expect(
      StyleSheet.flatten(
        screen.getByTestId('read-aloud-control-track').props.style
      )
    ).toMatchObject({
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      borderRadius: 28,
      overflow: 'hidden',
    });
    expect(fill()).toMatchObject({ left: 0, top: 0, bottom: 0 });
  });

  it('labels the close button Close once finished and dismisses on press', () => {
    setStore({ messageId: 5, phase: 'finished' });
    renderControl();
    fireEvent.press(screen.getByLabelText('Close'));
    expect(useReadAloudStore.getState().dismiss).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['speaking', 'Playing, 0:12 of 0:48'],
    ['paused', 'Paused, 0:12 of 0:48'],
    ['finished', 'Finished'],
  ])('tells screen readers the state and position while %s', (phase, text) => {
    playAt(0.25);
    setStore({ messageId: 5, phase, totalSeconds: 48 });
    renderControl();
    expect(toggleValue()).toEqual({ text });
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
    expect(status().props.numberOfLines).toBe(1);
    expect(status().props.maxFontSizeMultiplier).toBe(1.5);
    expect(
      StyleSheet.flatten(
        screen.getByTestId('read-aloud-control-status-slot').props.style
      )
    ).toMatchObject({ flexShrink: 1, minWidth: 0, overflow: 'hidden' });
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

    it('keeps the ticking time out of the live region and announces only the phase', () => {
      jest.useFakeTimers();
      try {
        playAt(0.25);
        setStore({ messageId: 5, phase: 'speaking', totalSeconds: 48 });
        renderControl();
        const announcer = () =>
          screen.getByTestId('read-aloud-control-announcer');
        expect(status().props.accessibilityLiveRegion).toBeUndefined();
        expect(announcer().props.accessibilityLiveRegion).toBe('polite');
        expect(announcer().props.children).toBe('Playing');
        playAt(0.5);
        act(() => jest.advanceTimersByTime(READ_ALOUD_PLAYBACK_POLL_MS));
        expect(announcer().props.children).toBe('Playing');
        act(() => setStore({ phase: 'paused' }));
        expect(announcer().props.children).toBe('Paused');
      } finally {
        jest.useRealTimers();
      }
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

  it('draws its frame from the moment it appears, before the glass settles', () => {
    setStore({ messageId: 5, phase: 'preparing' });
    renderControl();
    expect(screen.getByTestId('read-aloud-control-frame')).toBeTruthy();
  });
});
