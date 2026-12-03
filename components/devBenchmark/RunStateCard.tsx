import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { PHASE_LABELS, type RunPhase } from '../../utils/devBenchmark/runPhase';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';

interface Props {
  phase: RunPhase;
  detail: string;
  canResume: boolean;
  onResume: () => void;
  onDiscard: () => void;
}

export const RunStateCard = ({
  phase,
  detail,
  canResume,
  onResume,
  onDiscard,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);

  const handleDiscard = () =>
    Alert.alert(
      'Discard this run?',
      'The saved report is deleted and cannot be resumed.',
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Discard', style: 'destructive', onPress: onDiscard },
      ]
    );

  return (
    <View testID="dev-benchmark-run-state" style={styles.container}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.title}
      >
        {PHASE_LABELS[phase]} {detail}
      </Text>
      <View style={styles.actions}>
        {canResume && (
          <PrimaryButton
            testID="dev-benchmark-resume"
            text="Resume"
            accessibilityRole="button"
            accessibilityHint="Continues the run from the first model that is not done"
            style={styles.resume}
            onPress={onResume}
          />
        )}
        <SecondaryButton
          testID="dev-benchmark-discard"
          text="Discard"
          accessibilityRole="button"
          accessibilityHint="Deletes the saved report of this run"
          style={styles.discard}
          onPress={handleDiscard}
        />
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: space.three,
    },
    actions: {
      flexDirection: 'row',
      gap: space.three,
    },
    resume: {
      flex: 2,
      width: 'auto',
    },
    discard: {
      flex: 1,
      width: 'auto',
    },
    title: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
  });
