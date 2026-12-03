import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import {
  formatDuration,
  formatPeakMemory,
  runProgress,
} from '../../utils/devBenchmark/progress';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';

interface Props {
  run: BenchmarkRun;
  queue: Array<{ modelId: number }>;
  activity: string;
  stopping: boolean;
  onStop: () => void;
}

const TICK_MS = 1000;
const BAR_HEIGHT = 8;

const useNow = (): number => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
};

export const RunProgress = ({
  run,
  queue,
  activity,
  stopping,
  onStop,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const now = useNow();
  const progress = runProgress(run, queue, now);

  const handleStop = () =>
    Alert.alert(
      'Stop the benchmark?',
      'The results so far are kept in the report. Your model is restored afterwards.',
      [
        { text: 'Keep running', style: 'cancel' },
        { text: 'Stop', style: 'destructive', onPress: onStop },
      ]
    );

  const where = [
    progress.modelName &&
      `Model ${progress.modelNumber}/${progress.modelCount} · ${progress.modelName}`,
    progress.scenarioTitle && progress.turnNumber && progress.turnCount
      ? `${progress.scenarioTitle} · turn ${progress.turnNumber}/${progress.turnCount}`
      : null,
  ].filter(Boolean);

  const timing = [
    `Elapsed ${formatDuration(progress.elapsedMs)}`,
    progress.etaMs === null
      ? 'ETA estimating…'
      : `ETA ~${formatDuration(progress.etaMs)}`,
    progress.peakMemoryBytes === null
      ? null
      : `Peak memory ${formatPeakMemory(progress.peakMemoryBytes)}`,
  ].filter(Boolean);

  return (
    <View
      testID="dev-benchmark-progress"
      style={styles.container}
      accessibilityRole="progressbar"
      accessibilityLabel={`Benchmark progress, ${progress.turnsDone} of ${progress.turnsTotal} turns`}
      accessibilityValue={{
        min: 0,
        max: progress.turnsTotal,
        now: progress.turnsDone,
      }}
    >
      <Text style={styles.activity}>{activity || 'Working…'}</Text>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            { width: `${Math.round(progress.fraction * 100)}%` },
          ]}
        />
      </View>
      <Text style={styles.line}>
        {progress.turnsDone} of ~{progress.turnsTotal} turns
      </Text>
      {where.map((line) => (
        <Text key={String(line)} style={styles.line}>
          {line}
        </Text>
      ))}
      <Text testID="dev-benchmark-timing" style={styles.line}>
        {timing.join(' · ')}
      </Text>
      <Pressable
        testID="dev-benchmark-stop"
        accessibilityRole="button"
        accessibilityLabel="Stop the benchmark"
        accessibilityHint="Asks for confirmation first"
        disabled={stopping}
        onPress={handleStop}
        style={({ pressed }) => [
          styles.stop,
          stopping && styles.stopping,
          pressed && pressedOpacity,
        ]}
      >
        <Text style={styles.stopText}>{stopping ? 'Stopping…' : 'Stop'}</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: space.two,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    activity: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    track: {
      height: BAR_HEIGHT,
      borderRadius: radius.full,
      overflow: 'hidden',
      backgroundColor: theme.border.soft,
    },
    fill: {
      height: BAR_HEIGHT,
      borderRadius: radius.full,
      backgroundColor: theme.bg.main,
    },
    line: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    stop: {
      marginTop: space.two,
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
