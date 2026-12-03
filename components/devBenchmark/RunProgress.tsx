import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { formatDuration, runProgress } from '../../utils/devBenchmark/progress';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';
import { ScoreBar } from './ScoreBar';

interface Props {
  run: BenchmarkRun;
  queue: Array<{ modelId: number }>;
  activity: string;
  stopping: boolean;
  onStop: () => void;
}

const TICK_MS = 1000;
const FULL_PERCENT = 100;
const MS_PER_MINUTE = 60_000;
const PROGRESS_BAR_HEIGHT = 10;

const useNow = (): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
};

export const timeLeftText = (etaMs: number | null): string => {
  if (etaMs === null) return 'estimating time left';
  const minutes = Math.max(1, Math.round(etaMs / MS_PER_MINUTE));
  return `~${minutes} min left`;
};

export const RunProgress = ({
  run,
  queue,
  activity,
  stopping,
  onStop,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const now = useNow();
  const progress = runProgress(run, queue, now);

  const pausable = run.mode !== 'quick';
  const verb = pausable ? 'Pause' : 'Stop';

  const handleStop = () =>
    Alert.alert(
      `${verb} the benchmark?`,
      'The results so far are kept in the report. Your model is restored afterwards.',
      [
        { text: 'Keep running', style: 'cancel' },
        { text: verb, style: 'destructive', onPress: onStop },
      ]
    );

  const summary = `${progress.turnsDone} of ${progress.turnsTotal} tests · ${timeLeftText(progress.etaMs)}`;

  return (
    <View testID="dev-benchmark-progress" style={styles.container}>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Benchmark progress, ${summary}`}
        accessibilityValue={{
          min: 0,
          max: progress.turnsTotal,
          now: progress.turnsDone,
        }}
        style={styles.progress}
      >
        <ScoreBar
          percent={progress.fraction * FULL_PERCENT}
          color={theme.bg.main}
          height={PROGRESS_BAR_HEIGHT}
        />
        <Text
          testID="dev-benchmark-timing"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.summary}
        >
          {summary}
        </Text>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          numberOfLines={1}
          style={styles.activity}
        >
          {activity || progress.modelName || 'Working…'} · elapsed{' '}
          {formatDuration(progress.elapsedMs)}
        </Text>
      </View>
      <Pressable
        testID="dev-benchmark-stop"
        accessibilityRole="button"
        accessibilityLabel={`${verb} the benchmark`}
        accessibilityHint="Asks for confirmation first"
        disabled={stopping}
        onPress={handleStop}
        style={({ pressed }) => [
          styles.stop,
          stopping && styles.stopping,
          pressed && pressedOpacity,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.stopText}
        >
          {stopping ? `${verb === 'Pause' ? 'Pausing' : 'Stopping'}…` : verb}
        </Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: space.three,
    },
    progress: {
      gap: space.two,
    },
    summary: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    activity: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    stop: {
      height: space.twelve,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: theme.text.error,
    },
    stopping: {
      opacity: 0.4,
    },
    stopText: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.error,
    },
  });
