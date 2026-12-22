import React, { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useScreenWidth, useSidebar } from '../drawer/SidebarContext';
import { useStableCallback } from '../../hooks/useStableCallback';

const WINDOW_SETTLE_MS = 450;
const SIDEBAR_SETTLE_FALLBACK_MS = 1500;

type Timer = ReturnType<typeof setTimeout>;

const dropTimer = (timer: RefObject<Timer | null>) => {
  if (timer.current) clearTimeout(timer.current);
  timer.current = null;
};

interface Props {
  onCentreMeasured: (centreX: number) => void;
  children: React.ReactNode;
}

const MeasuredHeaderTitle = ({ onCentreMeasured, children }: Props) => {
  const placedRef = useRef<ViewInstance>(null);
  const windowSettle = useRef<Timer | null>(null);
  const sidebarSlide = useRef<Timer | null>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { offsetX: paneOffset } = useScreenWidth();
  const placement = useRef({ windowWidth, paneOffset });
  const { onSettled: onSidebarSettled } = useSidebar();
  const reportCentre = useStableCallback(onCentreMeasured);

  const measure = useCallback(() => {
    placedRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) reportCentre(Math.round(x + width / 2));
    });
  }, [reportCentre]);

  const measureUnlessMoving = useCallback(() => {
    if (!windowSettle.current && !sidebarSlide.current) measure();
  }, [measure]);

  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [measure]);

  useEffect(() => {
    windowSettle.current = setTimeout(() => {
      windowSettle.current = null;
      measureUnlessMoving();
    }, WINDOW_SETTLE_MS);
    return () => dropTimer(windowSettle);
  }, [measureUnlessMoving, windowWidth, windowHeight]);

  useEffect(() => {
    const before = placement.current;
    placement.current = { windowWidth, paneOffset };
    const slides =
      before.windowWidth === windowWidth && before.paneOffset !== paneOffset;
    if (!slides) return;
    sidebarSlide.current = setTimeout(() => {
      sidebarSlide.current = null;
      measureUnlessMoving();
    }, SIDEBAR_SETTLE_FALLBACK_MS);
    return () => dropTimer(sidebarSlide);
  }, [measureUnlessMoving, paneOffset, windowWidth]);

  useEffect(
    () =>
      onSidebarSettled(() => {
        dropTimer(sidebarSlide);
        requestAnimationFrame(measureUnlessMoving);
      }),
    [measureUnlessMoving, onSidebarSettled]
  );

  return (
    <View ref={placedRef} onLayout={measureUnlessMoving}>
      {children}
    </View>
  );
};

export default MeasuredHeaderTitle;
