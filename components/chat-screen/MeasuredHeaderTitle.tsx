import React, { useCallback, useEffect, useRef } from 'react';
import { useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useScreenWidth, useSidebar } from '../drawer/SidebarContext';
import { useStableCallback } from '../../hooks/useStableCallback';

const WINDOW_SETTLE_MS = 450;
const SIDEBAR_SETTLE_FALLBACK_MS = 1500;

interface Props {
  onCentreMeasured: (centreX: number) => void;
  children: React.ReactNode;
}

const MeasuredHeaderTitle = ({ onCentreMeasured, children }: Props) => {
  const placedRef = useRef<ViewInstance>(null);
  const headerMoving = useRef(false);
  const sidebarFallback = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { offsetX: paneOffset } = useScreenWidth();
  const { onSettled: onSidebarSettled } = useSidebar();
  const reportCentre = useStableCallback(onCentreMeasured);

  const measure = useCallback(() => {
    placedRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) reportCentre(Math.round(x + width / 2));
    });
  }, [reportCentre]);

  const measureUnlessMoving = useCallback(() => {
    if (!headerMoving.current) measure();
  }, [measure]);

  const measureAtRest = useCallback(() => {
    headerMoving.current = false;
    measure();
  }, [measure]);

  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [measure]);

  useEffect(() => {
    headerMoving.current = true;
    const settled = setTimeout(measureAtRest, WINDOW_SETTLE_MS);
    return () => clearTimeout(settled);
  }, [measureAtRest, windowWidth, windowHeight]);

  const dropSidebarFallback = useCallback(() => {
    if (sidebarFallback.current) clearTimeout(sidebarFallback.current);
    sidebarFallback.current = null;
  }, []);

  useEffect(() => {
    headerMoving.current = true;
    sidebarFallback.current = setTimeout(
      measureAtRest,
      SIDEBAR_SETTLE_FALLBACK_MS
    );
    return dropSidebarFallback;
  }, [dropSidebarFallback, measureAtRest, paneOffset]);

  useEffect(
    () =>
      onSidebarSettled(() => {
        dropSidebarFallback();
        requestAnimationFrame(measureAtRest);
      }),
    [dropSidebarFallback, measureAtRest, onSidebarSettled]
  );

  return (
    <View ref={placedRef} onLayout={measureUnlessMoving}>
      {children}
    </View>
  );
};

export default MeasuredHeaderTitle;
