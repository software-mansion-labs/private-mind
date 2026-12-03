import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { formatDelta } from '../../utils/devBenchmark/delta';
import { scoreColor } from './verdictColor';

export interface HeroPart {
  key: string;
  title: string;
  value: number;
  unit?: string;
  note?: string;
}

export interface HeroNames {
  caption: string;
  score: string;
  parts: string;
}

export const GATE_NAMES: HeroNames = {
  caption: 'PM GATE SCORE',
  score: 'PM Gate Score',
  parts: 'quality, speed and stability',
};

export const STANDARD_NAMES: HeroNames = {
  caption: 'STANDARD SCORE',
  score: 'Standard score',
  parts: 'each suite against guessing',
};

interface Props {
  names: HeroNames;
  total: number;
  withRecords: boolean;
  extraLine?: string | null;
  statusLabel: string;
  recordPercent: number | null;
  recordLine: string | null;
  delta: number | null;
  comparisonPending: boolean;
  newRecord: boolean;
  firstReference: boolean;
  versionLine: string;
  parts: HeroPart[];
}

const TOTAL_FONT_SIZE = 96;
const TOTAL_LINE_HEIGHT = 104;
const EXPAND_MS = 220;

const PART_BASIS = '30%';

const badgeText = (
  newRecord: boolean,
  firstReference: boolean
): string | null => {
  if (newRecord) return 'New record';
  return firstReference ? 'Reference set' : null;
};

export const ScoreHero = ({
  names,
  total,
  withRecords,
  extraLine = null,
  statusLabel,
  recordPercent,
  recordLine,
  delta,
  comparisonPending,
  newRecord,
  firstReference,
  versionLine,
  parts,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const color = scoreColor(theme, total);
  const deltaText = formatDelta(delta);
  const recordText =
    recordPercent === null ? 'No reference yet' : `${recordPercent}% of record`;
  const badge = badgeText(newRecord, firstReference);
  const label = [
    `${names.score} ${total}`,
    extraLine,
    withRecords ? recordText : null,
    withRecords ? recordLine : null,
    deltaText ? `${deltaText} against the previous run` : null,
    versionLine,
    statusLabel,
  ]
    .filter(Boolean)
    .join('. ');

  const handleToggle = () => setExpanded((open) => !open);

  const renderPart = (part: HeroPart) => (
    <View
      key={part.key}
      testID={`dev-benchmark-subscore-${part.key}`}
      accessible
      accessibilityLabel={[
        `${part.title} ${part.value}${part.unit ?? ''}`,
        part.note,
      ]
        .filter(Boolean)
        .join(', ')}
      style={styles.subScore}
    >
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={[styles.subValue, { color: scoreColor(theme, part.value) }]}
      >
        {part.value}
        {part.unit ?? ''}
      </Text>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.subTitle}
      >
        {part.title}
      </Text>
      {part.note ? (
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.subNote}
        >
          {part.note}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.card}>
      <Pressable
        testID="dev-benchmark-score"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={
          expanded ? `Hides ${names.parts}` : `Shows ${names.parts}`
        }
        accessibilityState={{ expanded }}
        onPress={handleToggle}
        style={({ pressed }) => [styles.hero, pressed && pressedOpacity]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.caption}
        >
          {names.caption}
        </Text>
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
        {extraLine ? (
          <Text
            testID="dev-benchmark-extra-score"
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.record}
          >
            {extraLine}
          </Text>
        ) : null}
        {withRecords ? (
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.record}
          >
            {recordText}
            {recordLine ? ` · ${recordLine}` : ''}
          </Text>
        ) : null}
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
      </Pressable>
      {expanded && (
        <Animated.View
          testID="dev-benchmark-subscores"
          entering={FadeInDown.duration(EXPAND_MS)}
          exiting={FadeOut.duration(EXPAND_MS)}
          style={styles.subScores}
        >
          {parts.map(renderPart)}
        </Animated.View>
      )}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.three,
    },
    hero: {
      alignItems: 'center',
      gap: space.one,
      paddingVertical: space.four,
    },
    caption: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.xs,
      letterSpacing: 1,
      color: theme.text.defaultTertiary,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: space.two,
      marginTop: space.one,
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
      textAlign: 'center',
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    line: {
      textAlign: 'center',
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    subScores: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
    },
    subScore: {
      flexGrow: 1,
      flexBasis: PART_BASIS,
      alignItems: 'center',
      gap: space.half,
      paddingVertical: space.three,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    subValue: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xl,
    },
    subTitle: {
      textAlign: 'center',
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultSecondary,
    },
    subNote: {
      textAlign: 'center',
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
  });
