import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useTheme } from '../../context/ThemeContext';
import SidebarIcon from '../../assets/icons/sidebar.svg';
import { pressedOpacity } from '../../styles/pressable';
import {
  SIDEBAR_TOGGLE_MARGIN,
  SIDEBAR_TOGGLE_SIZE,
} from '../../constants/sidebar';
import { useDrawerTopRow } from '../../hooks/useDrawerTopRow';
import { Glass } from '../Glass';
import { headerGlassButtonFill } from '../HeaderGlassButton';
import { useSidebar } from './SidebarContext';

const ICON_WIDTH = 20;
const ICON_HEIGHT = 16;

const SidebarToggleButton = () => {
  const { theme } = useTheme();
  const { topPadding } = useDrawerTopRow();
  const { available, visible, toggle, toggleLeft } = useSidebar();
  const besideSearchOrInRailStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: toggleLeft.get() }],
  }));
  if (!available) return null;

  return (
    <Animated.View
      style={[styles.slot, { top: topPadding }, besideSearchOrInRailStyle]}
    >
      <Glass radius={SIDEBAR_TOGGLE_SIZE / 2} style={styles.button}>
        <Pressable
          onPress={toggle}
          style={({ pressed }) => [
            headerGlassButtonFill,
            pressed && pressedOpacity,
          ]}
          hitSlop={SIDEBAR_TOGGLE_MARGIN}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide chats' : 'Show chats'}
          testID="sidebar-toggle"
        >
          <SidebarIcon
            width={ICON_WIDTH}
            height={ICON_HEIGHT}
            color={theme.text.primary}
          />
        </Pressable>
      </Glass>
    </Animated.View>
  );
};

export default SidebarToggleButton;

const styles = StyleSheet.create({
  slot: {
    position: 'absolute',
    left: 0,
  },
  button: {
    width: SIDEBAR_TOGGLE_SIZE,
    height: SIDEBAR_TOGGLE_SIZE,
  },
});
