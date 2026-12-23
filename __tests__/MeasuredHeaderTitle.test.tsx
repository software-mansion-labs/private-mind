import React from 'react';
import { Text, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import MeasuredHeaderTitle from '../components/chat-screen/MeasuredHeaderTitle';

const mockPlace = { windowWidth: 466, offsetX: 0 };
const mockSettledListeners = new Set<() => void>();

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: mockPlace.windowWidth, height: 669 }),
}));

jest.mock('../components/drawer/SidebarContext', () => {
  const sidebar = {
    onSettled: (listener: () => void) => {
      mockSettledListeners.add(listener);
      return () => mockSettledListeners.delete(listener);
    },
  };
  return {
    useSidebar: () => sidebar,
    useScreenWidth: () => ({ offsetX: mockPlace.offsetX }),
  };
});

const FRAME_MS = 20;
const HEADER_AT_REST_MS = 500;
const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const settleSidebar = () =>
  act(() => mockSettledListeners.forEach((listener) => listener()));

describe('MeasuredHeaderTitle', () => {
  let titleX = 0;
  const onCentreMeasured = jest.fn();
  const title = () => (
    <MeasuredHeaderTitle onCentreMeasured={onCentreMeasured}>
      <Text>pill</Text>
    </MeasuredHeaderTitle>
  );

  const renderAtRest = () => {
    const screen = render(title());
    const host = screen.UNSAFE_getAllByType(View)[0];
    host.instance.measureInWindow = (
      report: (x: number, y: number, width: number, height: number) => void
    ) => report(titleX, 0, 100, 40);
    pass(HEADER_AT_REST_MS);
    onCentreMeasured.mockClear();
    return screen;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    mockPlace.windowWidth = 466;
    mockPlace.offsetX = 0;
    titleX = 0;
  });
  afterEach(() => jest.useRealTimers());

  it('waits for the header after the window changes, even when the sidebar settles at once', () => {
    const screen = renderAtRest();
    mockPlace.windowWidth = 951;
    mockPlace.offsetX = 76;
    titleX = 255;
    screen.rerender(title());
    settleSidebar();
    pass(FRAME_MS);
    expect(onCentreMeasured).not.toHaveBeenCalled();

    titleX = 432;
    pass(HEADER_AT_REST_MS);
    expect(onCentreMeasured.mock.calls).toEqual([[482]]);
  });

  it('measures as soon as a sidebar slide in the same window ends', () => {
    const screen = renderAtRest();
    mockPlace.offsetX = 320;
    screen.rerender(title());
    pass(HEADER_AT_REST_MS);
    expect(onCentreMeasured).not.toHaveBeenCalled();

    titleX = 554;
    settleSidebar();
    pass(FRAME_MS);
    expect(onCentreMeasured.mock.calls).toEqual([[604]]);
  });
});
