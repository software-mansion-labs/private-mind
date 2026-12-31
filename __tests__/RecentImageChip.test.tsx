import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import RecentImageChip from '../components/chat-screen/RecentImageChip';
import type { RecentImage } from '../utils/recentImage';

jest.mock('expo-clipboard', () => {
  const { View } = jest.requireActual('react-native');
  return { isPasteButtonAvailable: false, ClipboardPasteButton: View };
});

const systemPasteButtonIs = (available: boolean) => {
  jest.requireMock('expo-clipboard').isPasteButtonAvailable = available;
};

const screenshot: RecentImage = {
  kind: 'screenshot',
  id: 'asset-1',
  uri: 'ph://asset-1',
  freshSince: 0,
};

const copied: RecentImage = {
  kind: 'clipboard',
  id: 'clipboard',
  uri: null,
  freshSince: 0,
};

describe('RecentImageChip', () => {
  beforeEach(() => systemPasteButtonIs(false));

  it('attaches on a tap of the thumbnail row and dismisses on the cross', () => {
    const onAttach = jest.fn();
    const onDismiss = jest.fn();
    const { getByTestId, getByText } = render(
      <RecentImageChip
        image={screenshot}
        onAttach={onAttach}
        onPasted={jest.fn()}
        onDismiss={onDismiss}
      />
    );
    expect(getByText('Attach last screenshot')).toBeTruthy();
    expect(getByTestId('recent-image-thumb')).toBeTruthy();

    fireEvent.press(getByTestId('recent-image-attach'));
    expect(onAttach).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.press(getByTestId('recent-image-dismiss'));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('shows no preview of a copied image before the user asks to paste it', () => {
    const { queryByTestId, getByText } = render(
      <RecentImageChip
        image={copied}
        onAttach={jest.fn()}
        onPasted={jest.fn()}
        onDismiss={jest.fn()}
      />
    );
    expect(getByText('Paste copied image')).toBeTruthy();
    expect(queryByTestId('recent-image-thumb')).toBeNull();
  });

  it('hands a copied image to the system paste button where there is one', () => {
    systemPasteButtonIs(true);
    const onAttach = jest.fn();
    const onPasted = jest.fn();
    const { getByTestId, queryByTestId } = render(
      <RecentImageChip
        image={copied}
        onAttach={onAttach}
        onPasted={onPasted}
        onDismiss={jest.fn()}
      />
    );
    expect(queryByTestId('recent-image-attach')).toBeNull();

    const pasteButton = getByTestId('recent-image-system-paste');
    pasteButton.props.onPress({ type: 'text', text: 'not an image' });
    expect(onPasted).not.toHaveBeenCalled();

    pasteButton.props.onPress({
      type: 'image',
      data: 'data:image/png;base64,AAAA',
      size: { width: 1, height: 1 },
    });
    expect(onPasted).toHaveBeenCalledWith('data:image/png;base64,AAAA');
    expect(onAttach).not.toHaveBeenCalled();
  });

  it('keeps the thumbnail chip for a library image even with a system paste button', () => {
    systemPasteButtonIs(true);
    const { getByTestId, queryByTestId } = render(
      <RecentImageChip
        image={screenshot}
        onAttach={jest.fn()}
        onPasted={jest.fn()}
        onDismiss={jest.fn()}
      />
    );
    expect(getByTestId('recent-image-attach')).toBeTruthy();
    expect(queryByTestId('recent-image-system-paste')).toBeNull();
  });
});
