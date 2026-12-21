import React, { Profiler } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  CreateVoiceTile,
  ReadAloudVoiceTile,
} from '../components/settings/ReadAloudVoiceTile';
import {
  VOICE_TILE_PLAY_PREVIEW_HINT,
  VOICE_TILE_STOP_PREVIEW_HINT,
} from '../constants/copy/read-aloud-settings';
import { useReadAloudStore } from '../store/readAloudStore';
import {
  READ_ALOUD_PREVIEW_SENTENCES,
  READ_ALOUD_PREVIEW_SLOT,
} from '../constants/read-aloud';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({ theme: require('./helpers/renderWithTheme').testTheme }),
}));

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useReadAloudStore: create(() => ({
      messageId: null,
      voice: null,
      phase: 'idle',
      downloadProgress: 0,
      toggle: jest.fn(),
    })),
  };
});

const setStore = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

const toggle = () => useReadAloudStore.getState().toggle as jest.Mock;

const previewing = (voice: string, phase: string, downloadProgress = 0) =>
  setStore({
    messageId: READ_ALOUD_PREVIEW_SLOT,
    voice,
    phase,
    downloadProgress,
  });

const renderTile = (
  props: Partial<React.ComponentProps<typeof ReadAloudVoiceTile>> = {}
) =>
  render(
    <ReadAloudVoiceTile
      language="en"
      voice="en_female_narrator"
      label="Narrator"
      selected={false}
      onSelect={jest.fn()}
      {...props}
    />
  );

const tile = () => screen.getByRole('radio', { name: 'Narrator' });

beforeEach(() => {
  setStore({
    messageId: null,
    voice: null,
    phase: 'idle',
    downloadProgress: 0,
  });
  toggle().mockClear();
});

describe('ReadAloudVoiceTile', () => {
  it('is a radio named after the voice that reports its selected state', () => {
    renderTile({ selected: true });
    expect(tile().props.accessibilityState).toMatchObject({
      selected: true,
      checked: true,
    });
    expect(screen.getByTestId('read-aloud-voice-check')).toBeTruthy();
  });

  it('marks nothing on a voice that is not selected', () => {
    renderTile();
    expect(tile().props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.queryByTestId('read-aloud-voice-check')).toBeNull();
  });

  it('selects the voice and plays its preview sentence when tapped', () => {
    const onSelect = jest.fn();
    renderTile({ onSelect });
    fireEvent.press(tile());
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(toggle()).toHaveBeenCalledWith(READ_ALOUD_PREVIEW_SLOT, {
      text: READ_ALOUD_PREVIEW_SENTENCES.en,
      language: 'en',
      voice: 'en_female_narrator',
    });
  });

  it('only replays the preview when the selected voice is tapped again', () => {
    const onSelect = jest.fn();
    renderTile({ onSelect, selected: true });
    fireEvent.press(tile());
    expect(onSelect).not.toHaveBeenCalled();
    expect(toggle()).toHaveBeenCalledTimes(1);
  });

  it.each(['downloading', 'preparing', 'synthesizing', 'speaking', 'paused'])(
    'stops its own preview through the same toggle while it is %s',
    (phase) => {
      renderTile({ selected: true });
      act(() => previewing('en_female_narrator', phase));
      expect(tile().props.accessibilityHint).toBe(VOICE_TILE_STOP_PREVIEW_HINT);
      fireEvent.press(tile());
      expect(toggle()).toHaveBeenCalledWith(
        READ_ALOUD_PREVIEW_SLOT,
        expect.objectContaining({ voice: 'en_female_narrator' })
      );
    }
  );

  it.each(['speaking', 'buffering', 'paused'])(
    'shows the stop glyph while its own preview is %s',
    (phase) => {
      renderTile();
      act(() => previewing('en_female_narrator', phase));
      expect(tile().props.accessibilityHint).toBe(VOICE_TILE_STOP_PREVIEW_HINT);
      expect(screen.getByTestId('read-aloud-voice-stop-glyph')).toBeTruthy();
    }
  );

  it('shows no stop glyph while idle', () => {
    renderTile();
    expect(screen.queryByTestId('read-aloud-voice-stop-glyph')).toBeNull();
  });

  it('offers a plain preview while another voice is previewing', () => {
    renderTile();
    act(() => previewing('en_male_narrator', 'speaking'));
    expect(tile().props.accessibilityHint).toBe(VOICE_TILE_PLAY_PREVIEW_HINT);
  });

  it('offers a plain preview while a chat answer is being read', () => {
    renderTile();
    act(() =>
      setStore({ messageId: 7, voice: 'en_female_narrator', phase: 'speaking' })
    );
    expect(tile().props.accessibilityHint).toBe(VOICE_TILE_PLAY_PREVIEW_HINT);
  });

  it('shows the download percentage of its own preview', () => {
    renderTile();
    act(() => previewing('en_female_narrator', 'downloading', 0.42));
    expect(screen.getByText('42%')).toBeTruthy();
  });

  it('does not re-render for the download progress of another voice', () => {
    const onRender = jest.fn();
    render(
      <Profiler id="tile" onRender={onRender}>
        <ReadAloudVoiceTile
          language="en"
          voice="en_female_narrator"
          label="Narrator"
          selected={false}
          onSelect={jest.fn()}
        />
      </Profiler>
    );
    act(() => previewing('en_male_narrator', 'downloading', 0.1));
    const rendersAfterPhase = onRender.mock.calls.length;
    act(() => previewing('en_male_narrator', 'downloading', 0.2));
    act(() => previewing('en_male_narrator', 'downloading', 0.3));
    expect(onRender).toHaveBeenCalledTimes(rendersAfterPhase);
  });

  it('asks to delete a custom voice on a long press, without selecting it', () => {
    const onSelect = jest.fn();
    const onDelete = jest.fn();
    renderTile({ onSelect, onDelete });
    fireEvent(tile(), 'longPress');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    expect(toggle()).not.toHaveBeenCalled();
  });

  it('offers deleting a custom voice as a screen reader action', () => {
    const onDelete = jest.fn();
    renderTile({ onDelete });
    expect(tile().props.accessibilityActions).toEqual([
      { name: 'delete', label: 'Delete Narrator' },
    ]);
    fireEvent(tile(), 'accessibilityAction', {
      nativeEvent: { actionName: 'delete' },
    });
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('cannot delete a preset voice', () => {
    renderTile();
    expect(tile().props.accessibilityActions).toBeUndefined();
  });
});

describe('CreateVoiceTile', () => {
  it('is a labelled button that opens voice creation', () => {
    const onPress = jest.fn();
    render(<CreateVoiceTile onPress={onPress} />);
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Create a voice from your own recording',
      })
    );
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Create a voice')).toBeTruthy();
  });
});
