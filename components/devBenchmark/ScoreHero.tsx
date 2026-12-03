import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { formatDelta } from '../../utils/devBenchmark/delta';
import { scoreColor } from './verdictColor';

interface Props {
  total: number;
  statusLabel: string;
  recordPercent: number | null;
  delta: number | null;
  comparisonPending: boolean;
  newRecord: boolean;
  firstReference: boolean;
  versionLine: string;
  recordSourceLine: string | null;
}

const TOTAL_FONT_SIZE = 72;
const TOTAL_LINE_HEIGHT = 80;

const badgeText = (
  newRecord: boolean,
  firstReference: boolean
): string | null => {
  if (newRecord) return 'New record';
  return firstReference ? 'Reference set' : null;
};

export const ScoreHero = ({
  total,
  statusLabel,
  recordPercent,
  delta,
  comparisonPending,
  newRecord,
  firstReference,
  versionLine,
  recordSourceLine,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const color = scoreColor(theme, total);
  const deltaText = formatDelta(delta);
  const recordText =
    recordPercent === null ? 'No reference yet' : `${recordPercent}% of record`;
  const badge = badgeText(newRecord, firstReference);
  const label = [
    `PM Gate Score ${total}`,
    recordText,
    recordSourceLine,
    deltaText ? `${deltaText} against the previous run` : null,
    versionLine,
    statusLabel,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <View
      testID="dev-benchmark-score"
      accessible
      accessibilityLabel={label}
      style={styles.card}
    >
      <View style={styles.top}>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.caption}
        >
          PM Gate Score
        </Text>
        <View style={styles.chips}>
          {badge ? (
            <Text
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              style={[styles.chip, styles.badge]}
            >
              {badge}
            </Text>
          ) : null}
          <Text
            testID="dev-benchmark-status"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.chip}
          >
            {statusLabel}
          </Text>
        </View>
      </View>
      <View style={styles.scoreRow}>
        <Text
          testID="dev-benchmark-score-total"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.total, { color }]}
        >
          {total}
        </Text>
        {deltaText ? (
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={[
              styles.delta,
              {
                color:
                  delta !== null && delta < 0
                    ? theme.text.error
                    : theme.text.success,
              },
            ]}
          >
            {deltaText}
          </Text>
        ) : null}
      </View>
      <Text maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE} style={styles.record}>
        {recordText}
        {recordSourceLine ? (
          <Text style={styles.recordSource}> · {recordSourceLine}</Text>
        ) : null}
      </Text>
      {comparisonPending ? (
        <Text
          testID="dev-benchmark-compare-pending"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.line}
        >
          compare when finished
        </Text>
      ) : null}
      <Text
        testID="dev-benchmark-versions"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.line}
      >
        {versionLine}
      </Text>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.one,
      padding: space.five,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    top: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.two,
    },
    caption: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
    },
    chip: {
      overflow: 'hidden',
      paddingHorizontal: space.three,
      paddingVertical: space.one,
      borderRadius: radius.full,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.primary,
      backgroundColor: theme.bg.softSecondary,
    },
    badge: {
      color: theme.text.onSuccess,
      backgroundColor: theme.bg.success,
    },
    scoreRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: space.three,
    },
    total: {
      fontFamily: fontFamily.bold,
      fontSize: TOTAL_FONT_SIZE,
      lineHeight: TOTAL_LINE_HEIGHT,
    },
    delta: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.lg,
    },
    record: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    recordSource: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    line: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
