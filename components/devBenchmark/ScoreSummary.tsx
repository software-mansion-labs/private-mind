import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import DeviceInfo from 'react-native-device-info';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import { gateScore } from '../../utils/devBenchmark/score';
import { runStatusOf } from '../../utils/devBenchmark/report';
import type { BenchmarkRun, Verdict } from '../../utils/devBenchmark/types';
import type { DevBenchmarkStatus } from '../../store/devBenchmarkStore';
import { verdictColor } from './verdictColor';

interface Props {
  run: BenchmarkRun;
  status: DevBenchmarkStatus;
}

const PASSING_SCORE = 80;
const WARNING_SCORE = 60;
const TOTAL_FONT_SIZE = 48;
const TOTAL_LINE_HEIGHT = 52;

export const scoreVerdict = (total: number): Verdict => {
  if (total >= PASSING_SCORE) return 'pass';
  if (total >= WARNING_SCORE) return 'warn';
  return 'fail';
};

const RUN_STATUS_LABELS = {
  running: 'Running',
  finished: 'Finished',
  stopped: 'Stopped',
  interrupted: 'Interrupted',
} as const;

const statusLabel = (run: BenchmarkRun, status: DevBenchmarkStatus): string => {
  if (status === 'stopping') return 'Stopping';
  if (status === 'running') return 'Running';
  return RUN_STATUS_LABELS[runStatusOf(run)];
};

export const ScoreSummary = ({ run, status }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const score = useMemo(() => run.score ?? gateScore(run), [run]);
  const simulator = DeviceInfo.isEmulatorSync();
  const label = statusLabel(run, status);
  const caption =
    status === 'idle' || status === 'finished'
      ? 'PM Gate Score'
      : 'PM Gate Score so far';
  const totalColor = verdictColor(theme, scoreVerdict(score.total));

  const renderPart = (name: string, value: number) => (
    <View key={name} style={styles.part}>
      <Text style={styles.partValue}>{value}</Text>
      <Text style={styles.partName}>{name}</Text>
    </View>
  );

  return (
    <View
      testID="dev-benchmark-score"
      accessible
      accessibilityLabel={`PM Gate Score ${score.total}. Quality ${score.quality}, performance ${score.performance}, stability ${score.stability}. ${label}.`}
      style={styles.container}
    >
      <View style={styles.top}>
        <View style={styles.totalBlock}>
          <Text style={styles.caption}>{caption}</Text>
          <Text
            testID="dev-benchmark-score-total"
            style={[styles.total, { color: totalColor }]}
          >
            {score.total}
          </Text>
        </View>
        <View style={styles.parts}>
          {renderPart('Quality', score.quality)}
          {renderPart('Performance', score.performance)}
          {renderPart('Stability', score.stability)}
        </View>
      </View>
      {simulator && (
        <Text style={styles.simulator}>Simulator — speed not comparable</Text>
      )}
      <View style={styles.footer}>
        <Text style={styles.device}>
          {run.device.name} · {run.device.platform} {run.device.osVersion} ·{' '}
          {run.device.ramGB} GB RAM
        </Text>
        <Text style={styles.device}>
          v{run.appVersion} ({run.build}) · {run.mode} mode ·{' '}
          <Text testID="dev-benchmark-status" style={styles.status}>
            {label}
          </Text>
        </Text>
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      gap: space.three,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.four,
    },
    totalBlock: {
      gap: space.half,
    },
    caption: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    total: {
      fontFamily: fontFamily.bold,
      fontSize: TOTAL_FONT_SIZE,
      lineHeight: TOTAL_LINE_HEIGHT,
    },
    parts: {
      flexDirection: 'row',
      gap: space.four,
    },
    part: {
      alignItems: 'center',
    },
    partValue: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.lg,
      color: theme.text.primary,
    },
    partName: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    simulator: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.warning,
    },
    footer: {
      gap: space.half,
    },
    device: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultSecondary,
    },
    status: {
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
  });
