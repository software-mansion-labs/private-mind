import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudButton from '../components/chat-screen/ReadAloudButton';
import { useReadAloudStore } from '../store/readAloudStore';
import type { ReadAloudPlan } from '../utils/readAloudPlan';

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
      toggle: jest.fn(),
    })),
  };
});

const PLAN: ReadAloudPlan = {
  text: 'Hello there.',
  language: 'en',
  voice: 'en_female_narrator',
};

const setStore = (state: Record<string, unknown>) =>
  useReadAloudStore.setState(state as never);

beforeEach(() => {
  setStore({ messageId: null, phase: 'idle', downloadProgress: 0 });
});

describe('ReadAloudButton', () => {
  it('offers to read the answer when idle and starts it on press', () => {
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    fireEvent.press(screen.getByLabelText('Read aloud'));
    expect(useReadAloudStore.getState().toggle).toHaveBeenCalledWith(5, PLAN);
  });

  it.each([
    'downloading',
    'preparing',
    'synthesizing',
    'speaking',
    'buffering',
    'paused',
  ] as const)(
    'stays a speaker and ignores presses while its answer is %s',
    (phase) => {
      setStore({ messageId: 5, phase });
      (useReadAloudStore.getState().toggle as jest.Mock).mockClear();
      render(<ReadAloudButton messageId={5} plan={PLAN} />);
      fireEvent.press(screen.getByLabelText('Reading aloud'));
      expect(useReadAloudStore.getState().toggle).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Stop reading')).toBeNull();
    }
  );

  it('is active again and replays when its answer has finished', () => {
    setStore({ messageId: 5, phase: 'finished' });
    (useReadAloudStore.getState().toggle as jest.Mock).mockClear();
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    fireEvent.press(screen.getByLabelText('Read aloud'));
    expect(useReadAloudStore.getState().toggle).toHaveBeenCalledWith(5, PLAN);
  });

  it('stays idle on a message that is not the one being read', () => {
    setStore({ messageId: 9, phase: 'speaking' });
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    expect(screen.getByLabelText('Read aloud')).toBeTruthy();
  });
});
