import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ReadAloudButton from '../components/chat-screen/ReadAloudButton';
import { useReadAloudStore } from '../store/readAloudStore';
import type { ReadAloudPlan } from '../utils/read-aloud/readAloudPlan';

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
      listen: jest.fn(),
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
  it('offers to read the answer when idle and asks to listen on press', () => {
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    fireEvent.press(screen.getByLabelText('Listen'));
    expect(useReadAloudStore.getState().listen).toHaveBeenCalledWith(5, PLAN);
  });

  it.each([
    ['downloading', 'Preparing'],
    ['preparing', 'Preparing'],
    ['synthesizing', 'Preparing'],
    ['buffering', 'Preparing'],
    ['speaking', 'Playing'],
    ['paused', 'Paused'],
  ] as const)(
    'is labelled from the phase and ignores presses while its answer is %s',
    (phase, label) => {
      setStore({ messageId: 5, phase });
      (useReadAloudStore.getState().listen as jest.Mock).mockClear();
      render(<ReadAloudButton messageId={5} plan={PLAN} />);
      fireEvent.press(screen.getByLabelText(label));
      expect(useReadAloudStore.getState().listen).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Stop')).toBeNull();
    }
  );

  it('is enabled and labelled Listen again when its answer has finished', () => {
    setStore({ messageId: 5, phase: 'finished' });
    (useReadAloudStore.getState().listen as jest.Mock).mockClear();
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    fireEvent.press(screen.getByLabelText('Listen again'));
    expect(useReadAloudStore.getState().listen).toHaveBeenCalledWith(5, PLAN);
  });

  it('stays idle on a message that is not the one being read', () => {
    setStore({ messageId: 9, phase: 'speaking' });
    render(<ReadAloudButton messageId={5} plan={PLAN} />);
    expect(screen.getByLabelText('Listen')).toBeTruthy();
  });
});
