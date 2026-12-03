import { isSuiteOnlyMode } from '../../utils/devBenchmark/modePlan';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { formatDelta } from '../../utils/devBenchmark/delta';
import {
  compareVersions,
  versionPoints,
  type CategoryChange,
  type VersionPoint,
} from '../../utils/devBenchmark/trend';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { scoreColor, withAlpha } from './verdictColor';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';

const changeColor = (theme: Theme, delta: number | null): string => {
  if (delta === null) return theme.text.accent;
  if (delta === 0) return theme.text.defaultTertiary;
  return delta > 0 ? theme.text.success : theme.text.error;
};

const BAR_AREA_HEIGHT = 120;
const BAR_MIN_HEIGHT = 8;
const FULL_SCORE = 100;
const PAST_BAR_ALPHA = 0.45;
const CHIP_ALPHA = 0.14;

export const TrendScreen = () => {
  const { styles, theme } = useThemedStyles(createStyles);
  const run = useDevBenchmarkStore((state) => state.run);
  const history = useDevBenchmarkStore((state) => state.history);
  const [picked, setPicked] = useState<{ from?: string; to?: string }>({});

  const points = run ? versionPoints(run, history) : [];
  const isStandardTrend = !!run && isSuiteOnlyMode(run.mode);
  if (points.length === 0) {
    return (
      <BenchmarkFrame
        title="Compare versions"
        back
        testID="dev-benchmark-trend"
      >
        <Text style={styles.text}>No finished run to compare yet.</Text>
      </BenchmarkFrame>
    );
  }

  const byKey = (key?: string) => points.find((point) => point.key === key);
  const latest = points[points.length - 1]!;
  const to = byKey(picked.to) ?? latest;
  const defaultFrom = points[points.indexOf(to) - 1] ?? to;
  const from = byKey(picked.from) ?? defaultFrom;
  const comparison = compareVersions(from, to);
  const changed = comparison.changes.filter((change) => change.delta !== 0);

  const renderBar = (point: VersionPoint) => {
    const isLatest = point === latest;
    const color = scoreColor(theme, point.score);
    const height = Math.max(
      BAR_MIN_HEIGHT,
      Math.round((point.score / FULL_SCORE) * BAR_AREA_HEIGHT)
    );
    return (
      <View
        key={point.key}
        testID={`dev-benchmark-trend-bar-${point.key}`}
        accessible
        accessibilityLabel={`${point.label}, score ${point.score}${isLatest ? ', current' : ''}`}
        style={styles.barColumn}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.barScore}
        >
          {point.score}
        </Text>
        <View
          style={[
            styles.bar,
            {
              height,
              backgroundColor: isLatest
                ? color
                : withAlpha(color, PAST_BAR_ALPHA),
            },
          ]}
        />
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.barLabel, isLatest && styles.barLabelCurrent]}
        >
          {point.label}
        </Text>
      </View>
    );
  };

  const renderChip = (change: CategoryChange) => {
    const text =
      change.delta === null
        ? `${change.title} ${change.from === null ? 'new' : 'removed'} · ${change.to ?? change.from}`
        : `${change.title} ${formatDelta(change.delta)}`;
    const color = changeColor(theme, change.delta);
    return (
      <Text
        key={change.id}
        testID={`dev-benchmark-trend-chip-${change.id}`}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={[
          styles.chip,
          { color, backgroundColor: withAlpha(color, CHIP_ALPHA) },
        ]}
      >
        {text}
      </Text>
    );
  };

  const renderPick = (side: 'from' | 'to', point: VersionPoint) => {
    const selected = (side === 'from' ? from : to) === point;
    const handlePress = () =>
      setPicked((current) => ({ ...current, [side]: point.key }));
    return (
      <Pressable
        key={point.key}
        testID={`dev-benchmark-trend-pick-${side}-${point.key}`}
        accessibilityRole="button"
        accessibilityLabel={`${side === 'from' ? 'Compare from' : 'Compare to'} ${point.label}`}
        accessibilityState={{ selected }}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.pick,
          selected && styles.pickSelected,
          pressed && pressedOpacity,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.pickText, selected && styles.pickTextSelected]}
        >
          {point.label}
        </Text>
      </Pressable>
    );
  };

  const renderChangeRow = (change: CategoryChange) => (
    <View key={change.id} style={styles.changeRow}>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.changeTitle}
      >
        {change.title}
      </Text>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.changeValue}
      >
        {change.from === null ? '—' : `${change.from}%`} →{' '}
        {change.to === null ? '—' : `${change.to}%`}
      </Text>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={[
          styles.changeDelta,
          { color: changeColor(theme, change.delta) },
        ]}
      >
        {change.delta === null ? '' : formatDelta(change.delta)}
      </Text>
    </View>
  );

  return (
    <BenchmarkFrame title="Compare versions" back testID="dev-benchmark-trend">
      <Card
        title={`${isStandardTrend ? 'Standard score' : 'PM Gate Score'} per version`}
      >
        <View style={styles.bars}>{points.map(renderBar)}</View>
      </Card>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.heading}
      >
        {from === to
          ? 'Only one version so far'
          : `What changed since ${from.label}`}
      </Text>
      {from !== to && (
        <View testID="dev-benchmark-trend-chips" style={styles.chips}>
          {changed.length > 0 ? (
            changed.map(renderChip)
          ) : (
            <Text style={styles.text}>No category changed.</Text>
          )}
        </View>
      )}
      <Card title="Compare two versions">
        <Text style={styles.text}>From</Text>
        <View style={styles.picks}>
          {points.map((point) => renderPick('from', point))}
        </View>
        <Text style={styles.text}>To</Text>
        <View style={styles.picks}>
          {points.map((point) => renderPick('to', point))}
        </View>
        <View testID="dev-benchmark-trend-compare" style={styles.compare}>
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.compareScore}
          >
            Score {from.score} → {to.score} (
            {formatDelta(comparison.scoreDelta)})
          </Text>
          {comparison.changes.map(renderChangeRow)}
        </View>
      </Card>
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
    heading: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    bars: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: space.two,
      height: BAR_AREA_HEIGHT + space.twelve,
    },
    barColumn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: space.one,
    },
    bar: {
      width: '100%',
      borderTopLeftRadius: radius.twelve,
      borderTopRightRadius: radius.twelve,
      borderBottomLeftRadius: space.one,
      borderBottomRightRadius: space.one,
    },
    barScore: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xs,
      color: theme.text.primary,
    },
    barLabel: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xxs,
      textAlign: 'center',
      color: theme.text.defaultTertiary,
    },
    barLabelCurrent: {
      fontFamily: fontFamily.bold,
      color: theme.text.primary,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
    },
    chip: {
      overflow: 'hidden',
      paddingHorizontal: space.three,
      paddingVertical: space.two,
      borderRadius: radius.full,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
    },
    picks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
    },
    pick: {
      paddingHorizontal: space.three,
      paddingVertical: space.two,
      borderRadius: radius.full,
      backgroundColor: theme.bg.softSecondary,
    },
    pickSelected: {
      backgroundColor: theme.bg.main,
    },
    pickText: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.primary,
    },
    pickTextSelected: {
      color: theme.text.onBrand,
    },
    compare: {
      gap: space.two,
    },
    compareScore: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    changeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    changeTitle: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    changeValue: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    changeDelta: {
      minWidth: space.ten,
      textAlign: 'right',
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
    },
  });
