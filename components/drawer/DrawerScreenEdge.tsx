import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme, withAlpha } from '../../styles/colors';
import {
  cornerRadiusStyle,
  type CornerRadii,
} from '../../modules/display-corners';

const RAISED_SCREEN_EDGE_WIDTH = 0.5;

interface Props {
  progress: SharedValue<number>;
  searchExpansion: SharedValue<number>;
  drawerWidth: number;
  cornerRadii: CornerRadii;
}

const DrawerScreenEdge = ({
  progress,
  searchExpansion,
  drawerWidth,
  cornerRadii,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - searchExpansion.get(),
    transform: [{ translateX: progress.get() * drawerWidth }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.edge, cornerRadiusStyle(cornerRadii), animatedStyle]}
    />
  );
};

export default DrawerScreenEdge;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    edge: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      borderCurve: 'continuous',
      borderWidth: RAISED_SCREEN_EDGE_WIDTH,
      borderColor: withAlpha(theme.bg.strongPrimary, 0.06),
    },
  });
