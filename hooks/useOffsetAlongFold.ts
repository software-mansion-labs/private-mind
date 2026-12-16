import { useState } from 'react';
import { useDerivedValue } from 'react-native-reanimated';
import {
  useSettledPaneInset,
  useSidebar,
} from '../components/drawer/SidebarContext';

interface Span {
  fromOffset: number;
  fromInset: number;
  toOffset: number;
  toInset: number;
}

export const offsetAlongFold = (span: Span, liveInset: number) => {
  'worklet';
  if (span.fromInset === span.toInset) return span.toOffset;
  const travelled =
    (liveInset - span.fromInset) / (span.toInset - span.fromInset);
  return (
    span.fromOffset +
    (span.toOffset - span.fromOffset) * Math.min(1, Math.max(0, travelled))
  );
};

export function useOffsetAlongFold(offset: number) {
  const inset = useSettledPaneInset();
  const { paneInset } = useSidebar();
  const [span, setSpan] = useState<Span>({
    fromOffset: offset,
    fromInset: inset,
    toOffset: offset,
    toInset: inset,
  });
  if (span.toOffset !== offset || span.toInset !== inset) {
    setSpan({
      fromOffset: span.toOffset,
      fromInset: span.toInset,
      toOffset: offset,
      toInset: inset,
    });
  }
  return useDerivedValue(() => offsetAlongFold(span, paneInset.get()));
}
