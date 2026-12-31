import { act, renderHook } from '@testing-library/react-native';
import type { HostInstance, TextLayoutEvent, ViewInstance } from 'react-native';
import { useHeadingAnchor } from '../components/chat-screen/useHeadingAnchor';

const mockPaneWidthSettledListeners = new Set<() => void>();
jest.mock('../components/drawer/SidebarContext', () => ({
  useSidebar: () => ({
    onSettled: (listener: () => void) => {
      mockPaneWidthSettledListeners.add(listener);
      return () => mockPaneWidthSettledListeners.delete(listener);
    },
  }),
}));

const LINE = { x: 0, y: 2, width: 200, height: 40, ascender: 30 };

const textLayout = (lineCount: number) =>
  ({
    nativeEvent: { lines: Array.from({ length: lineCount }, () => LINE) },
  }) as unknown as TextLayoutEvent;

const renderAnchor = (startShift = 0) => {
  const frame = { x: 20, y: 300, width: 240 };
  const container = { current: {} as ViewInstance };
  const hook = renderHook(
    ({ height, shift }: { height: number; shift?: number }) =>
      useHeadingAnchor(container, height, shift),
    { initialProps: { height: 800, shift: startShift } }
  );
  hook.result.current.textRef.current = {
    measureLayout: (
      _host: unknown,
      onSuccess: (x: number, y: number, width: number) => void
    ) => onSuccess(frame.x, frame.y, frame.width),
  } as unknown as HostInstance;
  return { hook, frame };
};

describe('useHeadingAnchor', () => {
  it('is undecided until the heading text has been laid out', () => {
    const { hook } = renderAnchor();
    hook.rerender({ height: 700 });
    expect(hook.result.current.anchor).toBeUndefined();
  });

  it('anchors the centred line on its baseline', () => {
    const { hook } = renderAnchor();
    act(() => hook.result.current.onTextLayout(textLayout(1)));
    expect(hook.result.current.anchor).toEqual({
      left: 40,
      baseline: 332,
      width: 200,
    });
  });

  it('follows the heading when the container height moves it', () => {
    const { hook, frame } = renderAnchor();
    act(() => hook.result.current.onTextLayout(textLayout(1)));
    frame.y = 250;
    hook.rerender({ height: 700 });
    expect(hook.result.current.anchor?.baseline).toBe(282);
  });

  it('keeps the same anchor when a re-measure changes nothing', () => {
    const { hook } = renderAnchor();
    act(() => hook.result.current.onTextLayout(textLayout(1)));
    const first = hook.result.current.anchor;
    hook.rerender({ height: 700 });
    expect(hook.result.current.anchor).toBe(first);
  });

  it('follows a heading moved sideways by a transform, which the layout measurement leaves out', () => {
    const { hook } = renderAnchor(10);
    act(() => hook.result.current.onTextLayout(textLayout(1)));
    expect(hook.result.current.anchor?.left).toBe(50);

    hook.rerender({ height: 800, shift: -6 });
    expect(hook.result.current.anchor?.left).toBe(34);
  });

  it('follows the heading once the pane beside the chat list has a new width, which changes no height', () => {
    jest.useFakeTimers();
    const { hook, frame } = renderAnchor();
    act(() => hook.result.current.onTextLayout(textLayout(1)));
    frame.x = 152;

    act(() => {
      mockPaneWidthSettledListeners.forEach((listener) => listener());
      jest.runAllTimers();
    });

    expect(hook.result.current.anchor?.left).toBe(172);
    jest.useRealTimers();
  });

  it('gives up on a heading that wraps', () => {
    const { hook } = renderAnchor();
    act(() => hook.result.current.onTextLayout(textLayout(2)));
    expect(hook.result.current.anchor).toBeNull();
  });
});
