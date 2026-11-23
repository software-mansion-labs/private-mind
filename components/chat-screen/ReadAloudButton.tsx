import React, { useCallback } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import type { ReadAloudPlan } from '../../utils/readAloudPlan';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import VolumeIcon from '../../assets/icons/volume.svg';

const ICON_SIZE = 20;
const BUTTON_SIZE = 28;
const BUTTON_RADIUS = 8;
const READING_OPACITY = 0.4;

const BUTTON_LABELS: Record<ReadAloudPhase, string> = {
  idle: 'Listen',
  downloading: 'Preparing',
  preparing: 'Preparing',
  synthesizing: 'Preparing',
  buffering: 'Preparing',
  speaking: 'Playing',
  paused: 'Paused',
  finished: 'Listen again',
};

type ReadAloudButtonProps = {
  messageId: number;
  plan: ReadAloudPlan;
};

export default function ReadAloudButton({
  messageId,
  plan,
}: ReadAloudButtonProps) {
  const { styles } = useThemedStyles(createStyles);
  const phase = useReadAloudStore((state) =>
    state.messageId === messageId ? state.phase : 'idle'
  );
  const isBeingRead = phase !== 'idle' && phase !== 'finished';
  const toggle = useReadAloudStore((state) => state.toggle);

  const handlePress = useCallback(() => {
    toggle(messageId, plan);
  }, [toggle, messageId, plan]);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        isBeingRead && styles.reading,
        pressed && pressedOpacity,
      ]}
      onPress={handlePress}
      disabled={isBeingRead}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={BUTTON_LABELS[phase]}
      accessibilityState={{ disabled: isBeingRead }}
      testID="read-aloud-button"
    >
      <VolumeIcon width={ICON_SIZE} height={ICON_SIZE} style={styles.icon} />
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    button: {
      minWidth: BUTTON_SIZE,
      height: BUTTON_SIZE,
      borderRadius: BUTTON_RADIUS,
      justifyContent: 'center',
      alignItems: 'center',
    },
    reading: {
      opacity: READING_OPACITY,
    },
    icon: {
      color: theme.text.primary,
    },
  });
