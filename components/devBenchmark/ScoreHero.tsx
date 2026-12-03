import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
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
  recordValue: number | null;
  delta: number | null;
  previousLabel: string | null;
  comparisonPending: boolean;
  newRecord: boolean;
  firstReference: boolean;
  deviceLine: string;
  versionLine: string;
  recordSourceLine: string | null;
  simulator: boolean;
}

const RING_SIZE = 128;
const RING_STROKE = 12;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const RING_CENTER = RING_SIZE / 2;
const FULL_PERCENT = 100;
const TOTAL_FONT_SIZE = 40;
const TOTAL_LINE_HEIGHT = 46;
const START_ANGLE = -90;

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
  recordValue,
  delta,
  previousLabel,
  comparisonPending,
  newRecord,
  firstReference,
  deviceLine,
  versionLine,
  recordSourceLine,
  simulator,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const color = scoreColor(theme, total);
  const fraction = Math.min(1, Math.max(0, total / FULL_PERCENT));
  const deltaText = formatDelta(delta);
  const recordText =
    recordPercent === null
      ? 'No reference yet'
      : `${recordPercent}% of record (${recordValue})`;
  const badge = badgeText(newRecord, firstReference);
  const label = [
    `PM Gate Score ${total}`,
    recordText,
    deltaText && previousLabel ? `${deltaText} against ${previousLabel}` : null,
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
      <View style={styles.ring}>
        <Svg width={RING_SIZE} height={RING_SIZE}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            stroke={theme.bg.softSecondary}
            strokeWidth={RING_STROKE}
            fill="none"
          />
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            stroke={color}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${RING_LENGTH * fraction} ${RING_LENGTH}`}
            rotation={START_ANGLE}
            origin={`${RING_CENTER}, ${RING_CENTER}`}
          />
        </Svg>
        <View style={styles.ringLabel}>
          <Text
            testID="dev-benchmark-score-total"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={[styles.total, { color }]}
          >
            {total}
          </Text>
        </View>
      </View>
      <View style={styles.side}>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.caption}
        >
          PM Gate Score
        </Text>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.record}
        >
          {recordText}
        </Text>
        {recordSourceLine ? (
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.device}
          >
            {recordSourceLine}
          </Text>
        ) : null}
        {deltaText && previousLabel ? (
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
            {deltaText} vs {previousLabel}
          </Text>
        ) : null}
        {comparisonPending ? (
          <Text
            testID="dev-benchmark-compare-pending"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.device}
          >
            compare when finished
          </Text>
        ) : null}
        <View style={styles.chips}>
          <Text
            testID="dev-benchmark-status"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.chip}
          >
            {statusLabel}
          </Text>
          {badge ? (
            <Text
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              style={[styles.chip, styles.badge]}
            >
              {badge}
            </Text>
          ) : null}
        </View>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          numberOfLines={1}
          style={styles.device}
        >
          {deviceLine}
          {simulator ? ' · simulator' : ''}
        </Text>
        <Text
          testID="dev-benchmark-versions"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.device}
        >
          {versionLine}
        </Text>
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.five,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    ring: {
      width: RING_SIZE,
      height: RING_SIZE,
    },
    ringLabel: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    total: {
      fontFamily: fontFamily.bold,
      fontSize: TOTAL_FONT_SIZE,
      lineHeight: TOTAL_LINE_HEIGHT,
    },
    side: {
      flex: 1,
      gap: space.one,
    },
    caption: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    record: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    delta: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
      marginTop: space.one,
    },
    chip: {
      overflow: 'hidden',
      paddingHorizontal: space.two,
      paddingVertical: space.half,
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
    device: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultSecondary,
    },
  });
