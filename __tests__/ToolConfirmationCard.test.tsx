import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ToolConfirmationCard from '../components/chat-screen/ToolConfirmationCard';
import { useToolConfirmationStore } from '../store/toolConfirmationStore';

const REQUEST = {
  title: 'Start a timer?',
  detail: '10 min · Pasta',
  confirmLabel: 'Start timer',
};

beforeEach(() => useToolConfirmationStore.setState({ pending: null }));

const ask = (messageLocalId: number) => {
  let answer!: Promise<boolean>;
  act(() => {
    answer = useToolConfirmationStore.getState().ask(messageLocalId, REQUEST);
  });
  return answer;
};

const widthCapOfButton = (label: string) => {
  let node = screen.getByText(label).parent;
  while (node && StyleSheet.flatten(node.props.style)?.maxWidth === undefined) {
    node = node.parent;
  }
  return StyleSheet.flatten(node?.props.style)?.maxWidth;
};

describe('ToolConfirmationCard', () => {
  it('keeps Cancel as wide as the confirm button on a wide screen', () => {
    render(<ToolConfirmationCard messageLocalId={3} />);
    void ask(3);
    expect(widthCapOfButton('Start timer')).toBeGreaterThan(0);
    expect(widthCapOfButton('Cancel')).toBe(widthCapOfButton('Start timer'));
  });

  it('shows what will happen on the message that asked', () => {
    render(<ToolConfirmationCard messageLocalId={3} />);
    void ask(3);
    expect(screen.getByText('Start a timer?')).toBeTruthy();
    expect(screen.getByText('10 min · Pasta')).toBeTruthy();
  });

  it('stays hidden on every other message', () => {
    render(<ToolConfirmationCard messageLocalId={4} />);
    void ask(3);
    expect(screen.queryByTestId('tool-confirmation-card')).toBeNull();
  });

  it('runs the action on Confirm and closes', async () => {
    render(<ToolConfirmationCard messageLocalId={3} />);
    const answer = ask(3);
    fireEvent.press(screen.getByText('Start timer'));
    await expect(answer).resolves.toBe(true);
    expect(screen.queryByTestId('tool-confirmation-card')).toBeNull();
  });

  it('cancels on Cancel', async () => {
    render(<ToolConfirmationCard messageLocalId={3} />);
    const answer = ask(3);
    fireEvent.press(screen.getByText('Cancel'));
    await expect(answer).resolves.toBe(false);
  });
});
