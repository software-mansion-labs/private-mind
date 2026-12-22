import {
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { HostInstance, TextLayoutEvent, ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSidebar } from '../drawer/SidebarContext';

type TextLayoutLine = TextLayoutEvent['nativeEvent']['lines'][number];

export interface HeadingAnchor {
  left: number;
  baseline: number;
  width: number;
}

type MeasuredAnchor = HeadingAnchor | null | undefined;

const sameAnchor = (a: MeasuredAnchor, b: MeasuredAnchor) =>
  a === b ||
  (!!a &&
    !!b &&
    a.left === b.left &&
    a.baseline === b.baseline &&
    a.width === b.width);

export const useHeadingAnchor = (
  container: RefObject<ViewInstance | null>,
  containerHeight: number,
  horizontalShift = 0
) => {
  const textRef = useRef<HostInstance>(null);
  const singleLine = useRef<TextLayoutLine | null | undefined>(undefined);
  const [anchor, setAnchor] = useState<MeasuredAnchor>(undefined);

  const settle = useCallback(
    (next: HeadingAnchor | null) =>
      setAnchor((current) => (sameAnchor(current, next) ? current : next)),
    []
  );

  const measure = useCallback(() => {
    const line = singleLine.current;
    if (line === undefined) return;
    const text = textRef.current;
    const host = container.current;
    if (!line || !text || !host) {
      settle(null);
      return;
    }
    text.measureLayout(
      host,
      (x, y, width) =>
        settle({
          left: x + (width - line.width) / 2 + horizontalShift,
          baseline: y + line.y + line.ascender,
          width: line.width,
        }),
      () => settle(null)
    );
  }, [container, horizontalShift, settle]);

  const onTextLayout = useCallback(
    (event: TextLayoutEvent) => {
      const { lines } = event.nativeEvent;
      singleLine.current = lines.length === 1 ? lines[0] : null;
      measure();
    },
    [measure]
  );

  const { left: leadingInset, right: trailingInset } = useSafeAreaInsets();
  useLayoutEffect(measure, [
    containerHeight,
    leadingInset,
    trailingInset,
    measure,
  ]);

  const { onSettled: onPaneWidthSettled } = useSidebar();
  useEffect(() => {
    let nextFrame: number | null = null;
    const stopListening = onPaneWidthSettled(() => {
      nextFrame = requestAnimationFrame(measure);
    });
    return () => {
      stopListening();
      if (nextFrame !== null) cancelAnimationFrame(nextFrame);
    };
  }, [measure, onPaneWidthSettled]);

  return { textRef, anchor, onTextLayout };
};
