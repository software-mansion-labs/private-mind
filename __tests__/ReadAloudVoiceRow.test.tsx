import React, { Profiler } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { ReadAloudVoiceRow } from '../components/settings/ReadAloudVoiceRow';
import { useReadAloudStore } from '../store/readAloudStore';
import { READ_ALOUD_PREVIEW_SLOT } from '../constants/read-aloud';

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

const previewing = (voice: string, phase: string, downloadProgress = 0) =>
  setStore({
    messageId: READ_ALOUD_PREVIEW_SLOT,
    voice,
    phase,
    downloadProgress,
  });

const renderRow = (
  props: Partial<React.ComponentProps<typeof ReadAloudVoiceRow>> = {}
) =>
  render(
    <ReadAloudVoiceRow
      language="en"
      voice="en_female_narrator"
      label="Narrator"
      selected={false}
      onSelect={jest.fn()}
      {...props}
    />
  );

beforeEach(() => {
  setStore({
    messageId: null,
    voice: null,
    phase: 'idle',
    downloadProgress: 0,
  });
  (useReadAloudStore.getState().toggle as jest.Mock).mockClear();
});

describe('ReadAloudVoiceRow', () => {
  it('keeps the radio free of nested buttons', () => {
    renderRow({ onDelete: jest.fn() });
    const radio = screen.getByRole('radio');
    expect(within(radio).queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByLabelText('Preview Narrator')).toBeTruthy();
    expect(screen.getByLabelText('Delete Narrator')).toBeTruthy();
  });

  it('selects through the radio and not through the action buttons', () => {
    const onSelect = jest.fn();
    const onDelete = jest.fn();
    renderRow({ onSelect, onDelete });
    fireEvent.press(screen.getByLabelText('Preview Narrator'));
    fireEvent.press(screen.getByLabelText('Delete Narrator'));
    expect(onSelect).not.toHaveBeenCalled();
    expect(onDelete).toHaveBeenCalledTimes(1);
    fireEvent.press(screen.getByRole('radio'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('reports the selected state on the radio', () => {
    renderRow({ selected: true });
    expect(screen.getByRole('radio').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('reserves the check width with a spacer instead of a hidden icon', () => {
    const view = renderRow({ selected: false });
    expect(JSON.stringify(view.toJSON())).not.toContain('"opacity":0');
    expect(screen.getByTestId('read-aloud-voice-check-spacer')).toBeTruthy();
    view.rerender(
      <ReadAloudVoiceRow
        language="en"
        voice="en_female_narrator"
        label="Narrator"
        selected
        onSelect={jest.fn()}
      />
    );
    expect(screen.queryByTestId('read-aloud-voice-check-spacer')).toBeNull();
  });

  it.each(['downloading', 'preparing', 'synthesizing', 'speaking', 'paused'])(
    'offers to stop the preview while it is %s',
    (phase) => {
      renderRow();
      act(() => previewing('en_female_narrator', phase));
      expect(screen.getByLabelText('Stop preview Narrator')).toBeTruthy();
      expect(screen.queryByLabelText('Preview Narrator')).toBeNull();
    }
  );

  it('offers a plain preview while another voice is previewing', () => {
    renderRow();
    act(() => previewing('en_male_narrator', 'speaking'));
    expect(screen.getByLabelText('Preview Narrator')).toBeTruthy();
  });

  it('shows the download percentage of its own preview', () => {
    renderRow();
    act(() => previewing('en_female_narrator', 'downloading', 0.42));
    expect(screen.getByText('42%')).toBeTruthy();
  });

  it('does not re-render for the download progress of another voice', () => {
    const onRender = jest.fn();
    render(
      <Profiler id="row" onRender={onRender}>
        <ReadAloudVoiceRow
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
});
