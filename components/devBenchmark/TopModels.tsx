import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { ModelEntry } from '../../utils/devBenchmark/leaderboard';
import { BarRow } from './BarRow';
import { Card } from './Card';

interface Props {
  entries: ModelEntry[];
}

export const TOP_MODEL_COUNT = 3;

const isScored = (entry: ModelEntry): boolean =>
  entry.score !== null &&
  (entry.state === 'tested' || entry.state === 'testing');

export const TopModels = ({ entries }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const top = entries.filter(isScored).slice(0, TOP_MODEL_COUNT);
  if (entries.length === 0) return null;

  const handleOpenModels = () => router.push('/dev-benchmark/models' as Href);

  const renderModel = (entry: ModelEntry) => {
    const name = entry.model.modelName;
    const score = entry.score ?? 0;
    const handlePress = () =>
      router.push(
        `/dev-benchmark/model?name=${encodeURIComponent(name)}` as Href
      );
    return (
      <BarRow
        key={entry.model.modelId}
        testID={`dev-benchmark-top-model-${entry.model.modelId}`}
        label={name}
        percent={score}
        valueText={`${score}`}
        accessibilityLabel={`${name}, score ${score}`}
        accessibilityHint="Opens the model"
        onPress={handlePress}
      />
    );
  };

  return (
    <Card testID="dev-benchmark-top-models" title="Top models">
      {top.map(renderModel)}
      <Pressable
        testID="dev-benchmark-open-models"
        accessibilityRole="button"
        accessibilityLabel="All models"
        onPress={handleOpenModels}
        style={({ pressed }) => pressed && pressedOpacity}
      >
        <Text maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE} style={styles.all}>
          All models
        </Text>
      </Pressable>
    </Card>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    all: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.accent,
    },
  });
