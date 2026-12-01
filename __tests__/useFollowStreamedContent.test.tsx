import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import {
  BOTTOM_SLACK_PX,
  FLING_VELOCITY,
  useFollowStreamedContent,
} from '../hooks/useFollowStreamedContent';

const VIEWPORT = 500;
const CONTENT = 2000;
const BOTTOM = CONTENT - VIEWPORT;
const READING_ABOVE = BOTTOM - 300;

const scrolledTo = (y: number, velocityY = 0) =>
  ({
    nativeEvent: {
      contentOffset: { x: 0, y },
      contentSize: { width: 300, height: CONTENT },
      layoutMeasurement: { width: 300, height: VIEWPORT },
      velocity: { x: 0, y: velocityY },
    },
  }) as NativeSyntheticEvent<NativeScrollEvent>;

const flung = FLING_VELOCITY * 10;

const setup = (streaming = true) => {
  const scrollToEnd = jest.fn();
  const view = renderHook(() =>
    useFollowStreamedContent<{ scrollToEnd: jest.Mock }>(streaming)
  );
  (view.result.current.scrollRef as { current: unknown }).current = {
    scrollToEnd,
  };
  return { ...view, scrollToEnd };
};

describe('following streamed text in a scroll view', () => {
  it('jumps to the newest text first, then glides as more arrives', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onContentSizeChange();
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd.mock.calls).toEqual([
      [{ animated: false }],
      [{ animated: true }],
    ]);
  });

  it('stays put once streaming has finished', () => {
    const { result, scrollToEnd } = setup(false);

    act(() => result.current.onContentSizeChange());

    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  it('never pulls the text away while the reader is dragging', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onScrollBeginDrag();
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  it('stays where the reader let go above the bottom', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onScrollBeginDrag();
      result.current.onScrollEndDrag(scrolledTo(READING_ABOVE));
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  it('follows again when the reader lets go at the bottom', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onScrollBeginDrag();
      result.current.onScrollEndDrag(scrolledTo(BOTTOM - BOTTOM_SLACK_PX));
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('waits for a fling to settle before deciding', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onScrollBeginDrag();
      result.current.onScrollEndDrag(scrolledTo(BOTTOM, flung));
      result.current.onContentSizeChange();
    });
    expect(scrollToEnd).not.toHaveBeenCalled();

    act(() => {
      result.current.onMomentumScrollEnd(scrolledTo(BOTTOM));
      result.current.onContentSizeChange();
    });
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('ignores momentum from its own scrolling', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onMomentumScrollEnd(scrolledTo(READING_ABOVE));
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  it('jumps straight to the end again after the sheet is reopened', () => {
    const { result, scrollToEnd } = setup();

    act(() => {
      result.current.onContentSizeChange();
      result.current.onScrollBeginDrag();
      result.current.onScrollEndDrag(scrolledTo(READING_ABOVE));
      result.current.resetFollowing();
      result.current.onContentSizeChange();
    });

    expect(scrollToEnd).toHaveBeenLastCalledWith({ animated: false });
  });
});
