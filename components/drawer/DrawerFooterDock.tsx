import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { getDrawerFooterHeight } from '../../constants/drawer-layout';
import { GlassScrollEdge } from '../chat-screen/GlassScrollEdge';
import { DrawerFooter } from './DrawerFooter';
import { useSidebar } from './SidebarContext';

interface Props {
  onNavigate?: () => void;
  newChatCollapse?: SharedValue<number>;
  width: number;
  opacity?: SharedValue<number>;
  hidden: boolean;
}

export const DrawerFooterDock = ({
  onNavigate,
  newChatCollapse,
  width,
  opacity,
  hidden,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const fallbackOpacity = useSharedValue(1);
  const opacityValue = opacity ?? fallbackOpacity;

  const fadeStyle = useAnimatedStyle(() => ({
    opacity: opacityValue.get(),
  }));
  const { engaged: sidebarEngaged, liveListWidth } = useSidebar();
  const liveWidthStyle = useAnimatedStyle(() => ({
    width: sidebarEngaged.get() ? liveListWidth.get() : width,
  }));

  return (
    <Animated.View
      style={[styles.layer, fadeStyle]}
      pointerEvents={hidden ? 'none' : 'box-none'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    >
      <GlassScrollEdge
        edge="bottom"
        anchor={getDrawerFooterHeight(theme.insets.bottom)}
        surface={theme.bg.drawer}
      />
      <Animated.View style={[styles.footer, { width }, liveWidthStyle]}>
        <DrawerFooter
          onNavigate={onNavigate}
          newChatCollapse={newChatCollapse}
        />
      </Animated.View>
    </Animated.View>
  );
};

const createStyles = () =>
  StyleSheet.create({
    layer: {
      ...StyleSheet.absoluteFill,
    },
    footer: {
      position: 'absolute',
      left: 0,
      bottom: 0,
    },
  });
