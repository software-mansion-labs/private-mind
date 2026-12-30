import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import RecentImageChip from '../components/chat-screen/RecentImageChip';
import type { RecentImage } from '../utils/recentImage';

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
  it('attaches on a tap of the thumbnail row and dismisses on the cross', () => {
    const onAttach = jest.fn();
    const onDismiss = jest.fn();
    const { getByTestId, getByText } = render(
      <RecentImageChip
        image={screenshot}
        onAttach={onAttach}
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
        onDismiss={jest.fn()}
      />
    );
    expect(getByText('Paste copied image')).toBeTruthy();
    expect(queryByTestId('recent-image-thumb')).toBeNull();
  });
});
