import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import QueuedMessages from '../components/chat-screen/QueuedMessages';
import type { QueuedMessage } from '../database/queuedMessageRepository';

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

const first: QueuedMessage = {
  id: 1,
  chatId: 7,
  text: 'And in Polish?',
  attachments: [],
};
const photoOnly: QueuedMessage = {
  id: 2,
  chatId: 7,
  text: '',
  attachments: [
    { id: 'a', type: 'image', uri: 'file:///a.png', status: 'ready' },
  ],
};

const renderQueue = (
  props: Partial<Parameters<typeof QueuedMessages>[0]> = {}
) =>
  render(
    <QueuedMessages
      messages={[first, photoOnly]}
      waitingForUser={false}
      onEdit={jest.fn()}
      onRemove={jest.fn()}
      onSendNext={jest.fn()}
      {...props}
    />
  );

describe('QueuedMessages', () => {
  it('draws nothing for an empty queue', () => {
    renderQueue({ messages: [] });
    expect(screen.queryByTestId('queued-messages')).toBeNull();
  });

  it('lists the waiting messages in order with their count', () => {
    renderQueue();
    expect(screen.getByText('Queued · 2')).toBeTruthy();
    expect(screen.getByText('And in Polish?')).toBeTruthy();
    expect(screen.getByText('Attachment')).toBeTruthy();
  });

  it('edits and removes the message of the row that was tapped', () => {
    const onEdit = jest.fn();
    const onRemove = jest.fn();
    renderQueue({ onEdit, onRemove });

    fireEvent.press(screen.getAllByTestId('queued-message-edit')[1]);
    expect(onEdit).toHaveBeenCalledWith(photoOnly);

    fireEvent.press(screen.getAllByTestId('queued-message-remove')[0]);
    expect(onRemove).toHaveBeenCalledWith(first);
  });

  it('offers Send next only while the queue waits for the user', () => {
    const onSendNext = jest.fn();
    const { rerender } = renderQueue({ onSendNext });
    expect(screen.queryByTestId('queued-send-next')).toBeNull();

    rerender(
      <QueuedMessages
        messages={[first]}
        waitingForUser
        onEdit={jest.fn()}
        onRemove={jest.fn()}
        onSendNext={onSendNext}
      />
    );
    fireEvent.press(screen.getByTestId('queued-send-next'));
    expect(onSendNext).toHaveBeenCalledTimes(1);
  });
});
