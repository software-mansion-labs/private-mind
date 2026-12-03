import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import type { VariantScore } from '../../utils/devBenchmark/categories';
import {
  formatPeakMemory,
  formatTtft,
} from '../../utils/devBenchmark/progress';
import { percentOfRecord } from '../../utils/devBenchmark/records';
import type { FailedTurn } from '../../utils/devBenchmark/report';
import { BarRow } from './BarRow';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { ProblemRow } from './ProblemRows';
import { ReverbResults } from './ReverbResults';
import { TurnDetailModal } from './TurnDetailModal';
import { shortDate, versionLabel } from '../../utils/devBenchmark/versionLabel';
import { VersionCaption } from './VersionCaption';
import { useBenchmarkData } from './useBenchmarkData';

const variantCost = (variant: VariantScore): string =>
  [
    `TTFT ${formatTtft(variant.ttftMs)}`,
    variant.peakMemoryBytes === null
      ? 'peak memory not measured'
      : `peak ${formatPeakMemory(variant.peakMemoryBytes)}`,
  ].join(' · ');

const fragileLine = (count: number): string =>
  count === 0
    ? 'No fragile turns: none passes at only one temperature.'
    : `${count} fragile ${count === 1 ? 'turn passes' : 'turns pass'} at only one temperature.`;

export const CategoryDetailScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { run, loaded } = useBenchmarkData();
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const handleCloseTurn = () => setOpenTurn(null);

  const category = loaded?.categories.find((item) => item.id === id);
  if (!loaded || !category) {
    return (
      <BenchmarkFrame title="Category" back>
        <Text style={styles.text}>No results for this category yet.</Text>
      </BenchmarkFrame>
    );
  }

  const models = [...category.models].sort((a, b) => b.percent - a.percent);
  const problems = loaded.problems.filter((item) =>
    item.categories.includes(category.id)
  );
  const record = percentOfRecord(
    Math.round(category.percent),
    loaded.reference?.categories[category.id]
  );

  const source = loaded.reference?.sources?.categories[category.id];
  const recordSource = source
    ? `record set in ${versionLabel(source.appVersion, source.build)} · ${shortDate(source.at)}`
    : null;

  const renderVariant = (variant: VariantScore) => (
    <BarRow
      key={variant.id}
      testID={`dev-benchmark-variant-${variant.id}`}
      label={variant.label}
      percent={variant.percent}
      valueText={`${Math.round(variant.percent)}%`}
      secondary={variantCost(variant)}
      accessibilityLabel={`${variant.label}, ${Math.round(variant.percent)} percent. ${variantCost(variant)}`}
    />
  );

  return (
    <BenchmarkFrame
      title={category.title}
      back
      testID="dev-benchmark-category-detail"
    >
      {run && <VersionCaption run={run} />}
      <Card title="Overall">
        <Text style={styles.score}>{Math.round(category.percent)}%</Text>
        <Text style={styles.text}>
          {category.passed}/{category.judged}
          {record === null ? '' : ` · ${record}% of record`}
        </Text>
        {recordSource && <Text style={styles.text}>{recordSource}</Text>}
      </Card>
      {category.variants && category.variants.length > 0 && (
        <Card
          testID="dev-benchmark-category-variants"
          title={
            category.id === 'robustness' ? 'Temperatures' : 'Context sizes'
          }
        >
          {category.variants.map(renderVariant)}
          {category.fragileTurns !== undefined && (
            <Text testID="dev-benchmark-fragile" style={styles.text}>
              {fragileLine(category.fragileTurns)}
            </Text>
          )}
        </Card>
      )}
      {models.length > 0 && (
        <Card title="Models">
          {models.map((model) => (
            <BarRow
              key={model.modelName}
              label={model.modelName}
              percent={model.percent}
              valueText={`${Math.round(model.percent)}%`}
              secondary={`${model.passed}/${model.judged} turns`}
              accessibilityLabel={`${model.modelName}, ${Math.round(model.percent)} percent`}
            />
          ))}
        </Card>
      )}
      {category.id === 'readAloud' && run?.reverb && (
        <ReverbResults reverb={run.reverb} />
      )}
      {problems.length > 0 && (
        <Card title={`Problems (${problems.length})`}>
          {problems.map((item) => (
            <ProblemRow key={item.key} item={item} onOpenTurn={setOpenTurn} />
          ))}
        </Card>
      )}
      <TurnDetailModal failedTurn={openTurn} onClose={handleCloseTurn} />
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    score: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xxl,
      color: theme.text.primary,
    },
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
