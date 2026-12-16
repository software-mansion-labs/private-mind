import React, {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  type AnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

interface FoldBackdropHost {
  setBackdrop: (backdrop: ReactNode) => void;
  foldShift: SharedValue<number>;
}

const FoldBackdropContext = createContext<FoldBackdropHost | null>(null);

export const FoldBackdropProvider = FoldBackdropContext.Provider;

export const FoldStrip = ({
  backdrop,
  hostWidth,
  widthStyle,
}: {
  backdrop: ReactNode;
  hostWidth: number;
  widthStyle: AnimatedStyle<ViewStyle>;
}) => {
  if (backdrop === null) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.strip, widthStyle]}>
      <View style={[styles.hostBox, { width: hostWidth }]}>{backdrop}</View>
    </Animated.View>
  );
};

export const FoldExtendedBackground = ({
  children,
}: {
  children: ReactNode;
}) => {
  const host = useContext(FoldBackdropContext);
  const setBackdrop = host?.setBackdrop;
  const foldShift = host?.foldShift;
  useLayoutEffect(() => {
    if (!setBackdrop) return;
    setBackdrop(children);
    return () => setBackdrop(null);
  }, [children, setBackdrop]);
  const reachUnderFoldStyle = useAnimatedStyle(() => ({
    left: foldShift ? -foldShift.get() : 0,
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, reachUnderFoldStyle]}
    >
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  strip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
  },
  hostBox: {
    flex: 1,
  },
});
