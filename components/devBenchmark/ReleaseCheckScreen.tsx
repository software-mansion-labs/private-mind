import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import knownFailures from '../../scripts/release-gate/known-failures.json';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import {
  releaseCheck,
  type KnownFailureTag,
  type ReleaseStatus,
  type TurnFlip,
} from '../../utils/devBenchmark/releaseCheck';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';

const KNOWN_FAILURES = knownFailures as KnownFailureTag[];

const STATUS_LABELS: Record<ReleaseStatus, string> = {
  pass: 'PASS',
  fail: 'FAIL',
  noBaseline: 'NO BASELINE',
};

const percentOf = (count: number, total: number): string =>
  total === 0 ? '–' : `${Math.round((100 * count) / total)}%`;

const flipLine = (flip: TurnFlip): string =>
  `${flip.model} · ${flip.scenario} turn ${flip.turn}${flip.check ? ` · ${flip.check}` : ''}`;

export const ReleaseCheckScreen = () => {
  const { styles, theme } = useThemedStyles(createStyles);
  const run = useDevBenchmarkStore((state) => state.run);
  const history = useDevBenchmarkStore((state) => state.history);
  const result = useMemo(
    () =>
      run?.mode === 'release'
        ? releaseCheck(run, history, KNOWN_FAILURES)
        : null,
    [run, history]
  );

  if (!result) {
    return (
      <BenchmarkFrame title="Release check" back testID="dev-benchmark-release">
        <Text style={styles.text}>
          No release check yet. Start one from New run.
        </Text>
      </BenchmarkFrame>
    );
  }

  const statusColor =
    result.status === 'fail' ? theme.text.error : theme.text.success;
  const renderFlip = (flip: TurnFlip) => (
    <Text
      key={`${flip.catalogId}|${flip.turnId}`}
      maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      style={styles.text}
    >
      {flipLine(flip)}
    </Text>
  );
  const renderReason = (reason: string) => (
    <Text
      key={reason}
      maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      style={styles.text}
    >
      {reason}
    </Text>
  );

  return (
    <BenchmarkFrame title="Release check" back testID="dev-benchmark-release">
      <Card>
        <Text
          testID="dev-benchmark-release-status"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.status, { color: statusColor }]}
        >
          {STATUS_LABELS[result.status]}
        </Text>
        {result.baselineVersion && (
          <Text style={styles.text}>
            against {result.baselineVersion}, {result.baselineStartedAt}
          </Text>
        )}
        {result.reasons.map(renderReason)}
      </Card>
      <Card title="Changes">
        <View style={styles.counts}>
          <Text style={styles.count}>
            {result.regressions.length} regressions
          </Text>
          <Text style={styles.count}>
            {result.improvements.length} improvements
          </Text>
          <Text style={styles.count}>{result.knownFlips.length} known</Text>
        </View>
        <Text style={styles.text}>
          First try {percentOf(result.now.firstTry, result.now.turns)} (before{' '}
          {percentOf(result.before.firstTry, result.before.turns)}) · after
          retry {percentOf(result.now.afterRetry, result.now.turns)} (before{' '}
          {percentOf(result.before.afterRetry, result.before.turns)}) on{' '}
          {result.now.turns} shared turns
        </Text>
      </Card>
      {result.regressions.length > 0 && (
        <Card title="Passed before, fails now">
          {result.regressions.map(renderFlip)}
        </Card>
      )}
      {result.improvements.length > 0 && (
        <Card title="Failed before, passes now">
          {result.improvements.map(renderFlip)}
        </Card>
      )}
      {result.speed.length > 0 && (
        <Card title="Decode speed">
          {result.speed.map((change) => (
            <Text
              key={change.catalogId}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              style={styles.text}
            >
              {change.model}: {change.before.toFixed(1)} →{' '}
              {change.now.toFixed(1)} tok/s ({Math.round(change.change * 100)}%,
              limit {Math.round(change.limit * 100)}%)
            </Text>
          ))}
        </Card>
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    status: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xxl,
    },
    counts: {
      flexDirection: 'row',
      gap: space.four,
    },
    count: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
  });
