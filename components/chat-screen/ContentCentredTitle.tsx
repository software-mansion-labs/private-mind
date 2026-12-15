import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

interface Props {
  centreX: number;
  children: React.ReactNode;
}

const ContentCentredTitle = ({ centreX, children }: Props) => {
  const placedRef = useRef<ViewInstance>(null);
  const [shift, setShift] = useState(0);

  const align = useCallback(() => {
    placedRef.current?.measureInWindow((x, _y, placedWidth) =>
      setShift(Math.round(centreX - (x + placedWidth / 2)))
    );
  }, [centreX]);

  useEffect(() => {
    const frame = requestAnimationFrame(align);
    return () => cancelAnimationFrame(frame);
  }, [align]);

  return (
    <View ref={placedRef} onLayout={align}>
      <View style={{ transform: [{ translateX: shift }] }}>{children}</View>
    </View>
  );
};

export default ContentCentredTitle;
