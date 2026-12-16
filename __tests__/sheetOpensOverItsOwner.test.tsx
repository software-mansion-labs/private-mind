import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

const mockSheetProps = jest.fn();
jest.mock('@gorhom/bottom-sheet', () => {
  const MockReact = require('react');
  const BottomSheetModal = MockReact.forwardRef(
    (props: { style?: unknown }, ref: React.Ref<unknown>) => {
      mockSheetProps(props);
      MockReact.useImperativeHandle(ref, () => ({
        present: jest.fn(),
        dismiss: jest.fn(),
      }));
      return null;
    }
  );
  return { BottomSheetModal };
});

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 951, height: 669, scale: 3, fontScale: 1 }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 20, bottom: 34, left: 0, right: 84 }),
}));

const DUO_FOLD = { x: 455.5, y: 0, width: 40, height: 669 };
const HALF_OPEN = [
  { kind: 'division', frame: DUO_FOLD, occludesContent: false },
];
let mockRegions: object[] = HALF_OPEN;
jest.mock('react-native-reserved-regions', () => ({
  useReservedRegions: () => mockRegions,
}));

import BackDismissibleSheetModal from '../components/bottomSheets/BackDismissibleSheetModal';
import { OnFoldSide } from '../components/fold/FoldSide';

const sheet = <BackDismissibleSheetModal>{null}</BackDismissibleSheetModal>;

const sheetSpan = () => {
  const { marginLeft, marginRight } = StyleSheet.flatten(
    mockSheetProps.mock.calls.at(-1)[0].style
  );
  return { from: marginLeft, to: 951 - marginRight };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRegions = HALF_OPEN;
});

describe('a sheet on the half-open Duo', () => {
  it('opens over the chat when it belongs to the chat', () => {
    render(sheet);

    expect(sheetSpan()).toEqual({
      from: DUO_FOLD.x + DUO_FOLD.width,
      to: 951 - 84,
    });
  });

  it('opens in the left half when it belongs to a screen shown there', () => {
    render(<OnFoldSide side="left">{sheet}</OnFoldSide>);

    expect(sheetSpan()).toEqual({ from: 0, to: DUO_FOLD.x });
  });

  it('stays centred on the flat device whichever side owns it', () => {
    mockRegions = [];
    render(<OnFoldSide side="left">{sheet}</OnFoldSide>);

    const { from, to } = sheetSpan();
    expect(to - from).toBe(540);
    expect(from).toBe(951 - 84 - to);
  });
});
