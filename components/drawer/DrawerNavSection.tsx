import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import CubeIcon from '../../assets/icons/cube.svg';
import { DrawerItem } from './DrawerItem';
import { Feedback } from '../../utils/Feedback';
import {
  NAV_COLLAPSE_DURATION,
  SECTION_GAP,
} from '../../constants/drawer-layout';
import { EMPHASIZED_STANDARD } from '../../constants/motion';
import {
  useTurnInFlight,
  useTurnLooksInFlight,
} from '../../hooks/useTurnInFlight';
import { showTurnInFlightNotice } from '../../utils/turnInFlightNotice';
import { useOwnFoldSide } from '../fold/FoldSide';

const NAV_EASING = Easing.bezier(...EMPHASIZED_STANDARD);

interface Props {
  collapsed: boolean;
  height: number;
  onMeasured: (height: number) => void;
}

export const DrawerNavSection = ({ collapsed, height, onMeasured }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const router = useRouter();
  const turnInFlight = useTurnInFlight();
  const looksLocked = useTurnLooksInFlight();
  const foldSide = useOwnFoldSide();

  const [rendered, setRendered] = useState(!collapsed);
  const progress = useSharedValue(collapsed ? 0 : 1);
  const isFirstRun = useRef(true);

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      return;
    }

    if (!collapsed) {
      setRendered(true);
      progress.set(
        withTiming(1, {
          duration: NAV_COLLAPSE_DURATION,
          easing: NAV_EASING,
        })
      );
      return;
    }

    progress.set(
      withTiming(
        0,
        { duration: NAV_COLLAPSE_DURATION, easing: NAV_EASING },
        (finished) => {
          if (finished) runOnJS(setRendered)(false);
        }
      )
    );
  }, [collapsed, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    if (!height) return {};

    return {
      height: interpolate(progress.get(), [0, 1], [0, height]),
      marginBottom: interpolate(progress.get(), [0, 1], [0, SECTION_GAP]),
      opacity: progress.get(),
    };
  });

  const handleSectionLayout = (event: LayoutChangeEvent) => {
    const measured = event.nativeEvent.layout.height;
    if (measured > 0) onMeasured(measured);
  };

  const openModelHub = () => {
    if (turnInFlight) {
      showTurnInFlightNotice(foldSide);
      return;
    }
    Feedback.navigate();
    router.push('/model-hub');
  };

  if (!rendered) return null;

  return (
    <Animated.View
      style={[styles.wrapper, animatedStyle]}
      pointerEvents={collapsed ? 'none' : 'auto'}
    >
      <View
        onLayout={handleSectionLayout}
        style={height ? styles.measuredContent : undefined}
      >
        <DrawerItem
          icon={<CubeIcon width={20} height={20} style={styles.icon} />}
          label="Manage models"
          testID="drawer-manage-models"
          dimmed={looksLocked}
          onPress={openModelHub}
        />
      </View>
    </Animated.View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    wrapper: {
      overflow: 'hidden',
      marginBottom: SECTION_GAP,
    },
    measuredContent: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },
    icon: {
      color: theme.text.primary,
    },
  });
