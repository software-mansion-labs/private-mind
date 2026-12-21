import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

const mockSheet = {
  mounts: 0,
  present: jest.fn(),
  lastId: 0,
  lastLocalId: undefined as number | undefined,
  lastInProgress: false,
};

jest.mock('../components/chat-screen/ThinkingSheet', () => {
  const { createElement, useEffect, useImperativeHandle } = require('react');
  const { View } = require('react-native');
  return function ThinkingSheetMock({
    ref,
    id,
    localId,
    inProgress,
  }: {
    ref: unknown;
    id: number;
    localId?: number;
    inProgress: boolean;
  }) {
    useImperativeHandle(ref, () => ({ present: mockSheet.present }));
    useEffect(() => {
      mockSheet.mounts += 1;
    }, []);
    mockSheet.lastId = id;
    mockSheet.lastLocalId = localId;
    mockSheet.lastInProgress = inProgress;
    return createElement(View, { testID: 'thinking-sheet' });
  };
});

import ThinkingBlock from '../components/chat-screen/ThinkingBlock';

const renderBlock = (
  props: Partial<React.ComponentProps<typeof ThinkingBlock>> = {}
) => render(<ThinkingBlock id={3} inProgress={false} {...props} />);

describe('the thinking line', () => {
  beforeEach(() => {
    mockSheet.mounts = 0;
    mockSheet.present.mockClear();
  });

  it('shows only the "Thinking..." title in the chat while thinking', () => {
    renderBlock({ inProgress: true });

    expect(screen.getByText('Thinking...')).toBeTruthy();
  });

  it('says "Thought details" once thinking is complete', () => {
    renderBlock({ inProgress: false });

    expect(screen.getByText('Thought details')).toBeTruthy();
    expect(screen.queryByText('Thinking...')).toBeNull();
  });

  it('shows the hop animation while the model is thinking', () => {
    renderBlock({ inProgress: true });

    expect(screen.getByTestId('thinking-indicator')).toBeTruthy();
  });

  it('opens the sheet for its own message when pressed after thinking', () => {
    renderBlock({ id: 12, localId: 7 });

    fireEvent.press(screen.getByTestId('thinking-toggle'));

    expect(mockSheet.present).toHaveBeenCalledTimes(1);
    expect(mockSheet.lastId).toBe(12);
    expect(mockSheet.lastLocalId).toBe(7);
  });

  it('opens the sheet while the model is still thinking', () => {
    renderBlock({ inProgress: true });

    fireEvent.press(screen.getByTestId('thinking-toggle'));

    expect(mockSheet.present).toHaveBeenCalledTimes(1);
    expect(mockSheet.lastInProgress).toBe(true);
  });

  it('keeps the same sheet mounted when thinking finishes', () => {
    const view = renderBlock({ id: -1, localId: 7, inProgress: true });

    view.rerender(<ThinkingBlock id={40} localId={7} inProgress={false} />);

    expect(mockSheet.mounts).toBe(1);
    expect(mockSheet.lastId).toBe(40);
    expect(mockSheet.lastInProgress).toBe(false);
  });
});
