import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  AppState,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useFocusEffect } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { space } from '../../constants/design-system';
import { PROMPT_SUGGESTION_ROWS } from '../../constants/default-prompts';
import DriftingPromptRow from './DriftingPromptRow';
import type { DriftDirection } from './promptRowMotion';

const ROW_DIRECTIONS: readonly DriftDirection[] = [-1, 1];
const ROW_GAP_BELOW_HEADER = space.two;
const ROW_FADE_MS = 180;

const useRowsRunning = (paused: boolean): boolean => {
  const [focused, setFocused] = useState(true);
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background'
  );

  const [screenReaderOn, setScreenReaderOn] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((enabled) => {
        if (mounted) setScreenReaderOn(enabled);
      })
      .catch((error) => {
        console.error('Failed to read the screen reader state:', error);
      });
    const subscription = AccessibilityInfo.addEventListener(
      'screenReaderChanged',
      setScreenReaderOn
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return !paused && focused && appActive && !screenReaderOn;
};

const RowClearOfHeader = ({
  roomAbove,
  children,
}: {
  roomAbove: SharedValue<number>;
  children: React.ReactNode;
}) => {
  const rowTop = useSharedValue(0);
  const visibility = useSharedValue(1);
  const [clear, setClear] = useState(true);

  useAnimatedReaction(
    () => roomAbove.get() + rowTop.get() >= ROW_GAP_BELOW_HEADER,
    (fits, previous) => {
      if (fits === previous) return;
      visibility.set(withTiming(fits ? 1 : 0, { duration: ROW_FADE_MS }));
      runOnJS(setClear)(fits);
    }
  );

  const fadeStyle = useAnimatedStyle(() => ({ opacity: visibility.get() }));
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => rowTop.set(event.nativeEvent.layout.y),
    [rowTop]
  );
  return (
    <Animated.View
      style={fadeStyle}
      pointerEvents={clear ? 'auto' : 'none'}
      onLayout={handleLayout}
    >
      {children}
    </Animated.View>
  );
};

interface Props {
  onSelectPrompt: (prompt: string) => void;
  paused?: boolean;
  roomAbove?: SharedValue<number>;
}

const PromptSuggestions = ({
  onSelectPrompt,
  paused = false,
  roomAbove,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const running = useRowsRunning(paused);

  return (
    <View style={styles.container}>
      {PROMPT_SUGGESTION_ROWS.map((row, index) => {
        const drifting = (
          <DriftingPromptRow
            suggestions={row}
            direction={ROW_DIRECTIONS[index]!}
            running={running}
            onSelectPrompt={onSelectPrompt}
          />
        );
        return roomAbove ? (
          <RowClearOfHeader key={row[0]!.id} roomAbove={roomAbove}>
            {drifting}
          </RowClearOfHeader>
        ) : (
          <React.Fragment key={row[0]!.id}>{drifting}</React.Fragment>
        );
      })}
    </View>
  );
};

export default memo(PromptSuggestions);

const createStyles = () =>
  StyleSheet.create({
    container: {
      gap: space.two,
    },
  });
