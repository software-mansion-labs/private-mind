import React, { useCallback, useEffect, useRef } from 'react';
import { useWindowDimensions, View, type ViewInstance } from 'react-native';

const ROTATION_SETTLE_MS = 450;

interface Props {
  onCentreMeasured: (centreX: number) => void;
  children: React.ReactNode;
}

const MeasuredHeaderTitle = ({ onCentreMeasured, children }: Props) => {
  const placedRef = useRef<ViewInstance>(null);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  const measure = useCallback(() => {
    placedRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) onCentreMeasured(Math.round(x + width / 2));
    });
  }, [onCentreMeasured]);

  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    const settled = setTimeout(measure, ROTATION_SETTLE_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settled);
    };
  }, [measure, windowWidth, windowHeight]);

  return (
    <View ref={placedRef} onLayout={measure}>
      {children}
    </View>
  );
};

export default MeasuredHeaderTitle;
