import React, { type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSidebar } from '../drawer/SidebarContext';

const LivePane = ({ children }: { children: ReactNode }) => {
  const { available, engaged, paneWidth, contentWidth, railMirrorInset } =
    useSidebar();
  const paneWideStyle = useAnimatedStyle(() => ({
    width: engaged.get() ? paneWidth.get() : '100%',
  }));
  const clearOfFoldAndRailStyle = useAnimatedStyle(() => ({
    width: engaged.get() ? contentWidth.get() : '100%',
    marginRight: railMirrorInset.get(),
  }));
  // Without a sidebar the static clamp wins at once; the animated widths only catch up some frames after the window changes.
  const asWideAsParent = !available && styles.asWideAsParent;
  return (
    <Animated.View style={[styles.fill, asWideAsParent, paneWideStyle]}>
      <Animated.View
        style={[
          styles.againstTrailingEdge,
          asWideAsParent,
          clearOfFoldAndRailStyle,
        ]}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
};

export default LivePane;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  againstTrailingEdge: {
    flex: 1,
    alignSelf: 'flex-end',
  },
  asWideAsParent: {
    minWidth: '100%',
    maxWidth: '100%',
  },
});
