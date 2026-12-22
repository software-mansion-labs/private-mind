import React from 'react';
import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import Toast from 'react-native-toast-message';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 951, height: 669, scale: 3, fontScale: 1 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 84 }),
}));
jest.mock('react-native-screens', () => ({
  FullWindowOverlay: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-toast-message', () =>
  jest.requireActual('../node_modules/react-native-toast-message/lib')
);
jest.mock('../utils/openAppSettings', () => ({ openAppSettings: jest.fn() }));

let mockSegments: string[] = [];
jest.mock('expo-router', () => ({ useSegments: () => mockSegments }));

const DUO_FOLD = { x: 455.5, y: 0, width: 40, height: 669 };
jest.mock('react-native-reserved-regions', () => ({
  useReservedRegions: () => [
    { kind: 'division', frame: DUO_FOLD, occludesContent: false },
  ],
}));

import AppToast from '../components/AppToast';

const LEFT_HALF = { from: 0, to: DUO_FOLD.x };
const RIGHT_HALF = { from: DUO_FOLD.x + DUO_FOLD.width, to: 951 - 84 };

const toastAreaAfterShowing = (props?: { foldSide: 'left' | 'right' }) => {
  const screen = render(<AppToast />);
  act(() => {
    Toast.show({ type: 'defaultToast', text1: 'Saved', props });
  });
  const { left, right } = StyleSheet.flatten(
    screen.getByTestId('toast-area').props.style
  );
  return { from: left, to: 951 - right };
};

beforeEach(() => {
  mockSegments = ['(drawer)', 'chat', '[id]'];
});

describe('a toast on the half-open Duo', () => {
  it('appears over the chat when nothing says where', () => {
    expect(toastAreaAfterShowing()).toEqual(RIGHT_HALF);
  });

  it('appears on the side its caller names', () => {
    expect(toastAreaAfterShowing({ foldSide: 'left' })).toEqual(LEFT_HALF);
  });

  it('appears over a modal that covers the chat, where the system shows it', () => {
    mockSegments = ['(modals)', 'settings'];

    expect(toastAreaAfterShowing()).toEqual(LEFT_HALF);
  });

  it('lets a caller in a modal still name the other side', () => {
    mockSegments = ['(modals)', 'settings'];

    expect(toastAreaAfterShowing({ foldSide: 'right' })).toEqual(RIGHT_HALF);
  });
});
