import { isSuiteOnlyMode } from '../../utils/devBenchmark/modePlan';
import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { formatTtft } from '../../utils/devBenchmark/progress';
import {
  formatTokPerS,
  type FailedTurn,
} from '../../utils/devBenchmark/report';
import { BarRow } from './BarRow';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { ProblemRow } from './ProblemRows';
import { TurnDetailModal } from './TurnDetailModal';
import { VersionCaption } from './VersionCaption';
import { useBenchmarkData } from './useBenchmarkData';

export const ModelDetailScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const { name } = useLocalSearchParams<{ name?: string }>();
  const { run, loaded } = useBenchmarkData();
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const handleCloseTurn = () => setOpenTurn(null);

  const entry = loaded?.entries.find((item) => item.model.modelName === name);
  if (!loaded || !entry) {
    return (
      <BenchmarkFrame title={name ?? 'Model'} back>
        <Text style={styles.text}>This model is not in the current run.</Text>
      </BenchmarkFrame>
    );
  }

  const rows = loaded.categories.flatMap((category) => {
    const own = category.models.find((item) => item.modelName === name);
    return own ? [{ category, own }] : [];
  });
  const turns = loaded.problems.filter(
    (item) => item.turn?.record.model === name
  );

  return (
    <BenchmarkFrame
      title={entry.model.modelName}
      back
      testID="dev-benchmark-model-detail"
    >
      {run && <VersionCaption run={run} />}
      {entry.score !== null && (
        <Card
          title={run && isSuiteOnlyMode(run.mode) ? 'Standard score' : 'Score'}
        >
          <Text style={styles.score}>{entry.score}</Text>
          <Text style={styles.text}>
            {formatTokPerS(entry.tokPerS)} tok/s · TTFT{' '}
            {formatTtft(entry.ttftMs)}
            {' · '}
            {entry.passed}/{entry.judged} turns passed
          </Text>
        </Card>
      )}
      {entry.model.loadError && (
        <Text style={styles.text}>Did not load: {entry.model.loadError}</Text>
      )}
      {rows.length > 0 && (
        <Card title="Categories">
          {rows.map(({ category, own }) => (
            <BarRow
              key={category.id}
              label={category.title}
              percent={own.percent}
              valueText={`${Math.round(own.percent)}%`}
              secondary={`${own.passed}/${own.judged} turns`}
              accessibilityLabel={`${category.title}, ${Math.round(own.percent)} percent`}
            />
          ))}
        </Card>
      )}
      {turns.length > 0 && (
        <Card title={`Failed answers (${turns.length})`}>
          {turns.map((item) => (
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
