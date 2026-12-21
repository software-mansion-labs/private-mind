import { useCallback, useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

export const BOTTOM_SLACK_PX = 24;
export const FLING_VELOCITY = 0.1;

type ScrollToEnd = { scrollToEnd: (options?: { animated: boolean }) => void };
type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

export const isNearBottom = ({
  contentOffset,
  contentSize,
  layoutMeasurement,
}: NativeScrollEvent): boolean =>
  contentOffset.y + layoutMeasurement.height >=
  contentSize.height - BOTTOM_SLACK_PX;

const willFling = ({ velocity }: NativeScrollEvent): boolean =>
  Math.abs(velocity?.y ?? 0) > FLING_VELOCITY;

export const useFollowStreamedContent = <T extends ScrollToEnd>(
  streaming: boolean
) => {
  const scrollRef = useRef<T>(null);
  const following = useRef(true);
  const caughtUp = useRef(false);
  const readerFlinging = useRef(false);

  const onContentSizeChange = useCallback(() => {
    if (!streaming || !following.current) return;
    scrollRef.current?.scrollToEnd({ animated: caughtUp.current });
    caughtUp.current = true;
  }, [streaming]);

  const onScrollBeginDrag = useCallback(() => {
    following.current = false;
    readerFlinging.current = false;
  }, []);

  const onScrollEndDrag = useCallback((event: ScrollEvent) => {
    readerFlinging.current = willFling(event.nativeEvent);
    if (readerFlinging.current) return;
    following.current = isNearBottom(event.nativeEvent);
  }, []);

  const onMomentumScrollEnd = useCallback((event: ScrollEvent) => {
    if (!readerFlinging.current) return;
    readerFlinging.current = false;
    following.current = isNearBottom(event.nativeEvent);
  }, []);

  const resetFollowing = useCallback(() => {
    following.current = true;
    caughtUp.current = false;
    readerFlinging.current = false;
  }, []);

  return {
    scrollRef,
    onContentSizeChange,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
    resetFollowing,
  };
};
