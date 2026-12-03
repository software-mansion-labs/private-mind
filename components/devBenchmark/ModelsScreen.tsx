import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { formatDelta } from '../../utils/devBenchmark/delta';
import type { ModelEntry } from '../../utils/devBenchmark/leaderboard';
import { formatTtft } from '../../utils/devBenchmark/progress';
import { formatTokPerS } from '../../utils/devBenchmark/report';
import { modelCatalogId } from '../../utils/devBenchmark/modelKeys';
import { percentOfRecord } from '../../utils/devBenchmark/records';
import { versionLabel } from '../../utils/devBenchmark/versionLabel';
import { BarRow } from './BarRow';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { VersionCaption } from './VersionCaption';
import { useBenchmarkData } from './useBenchmarkData';

const speedLine = (
  entry: ModelEntry,
  record: number | null,
  recordSource: string | null
): string => {
  const parts = [
    `${formatTokPerS(entry.tokPerS)} tok/s`,
    `TTFT ${formatTtft(entry.ttftMs)}`,
  ];
  if (record !== null) parts.push(`${record}% of record`);
  if (recordSource) parts.push(`record ${recordSource}`);
  if (entry.state === 'testing') parts.push('testing');
  return parts.join(' · ');
};

export const ModelsScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const { run, loaded } = useBenchmarkData();
  const entries = loaded?.entries ?? [];
  const scored = entries.filter(
    (entry) => entry.state === 'tested' || entry.state === 'testing'
  );
  const failed = entries.filter((entry) => entry.state === 'loadFailed');
  const skipped = entries.filter((entry) => entry.state === 'skipped');

  const renderScored = (entry: ModelEntry) => {
    const name = entry.model.modelName;
    const score = entry.score ?? 0;
    const key = modelCatalogId(entry.model);
    const delta = loaded?.comparison?.modelDeltas[key];
    const record = percentOfRecord(score, loaded?.reference?.models[key]);
    const source = loaded?.reference?.sources?.models[key];
    const recordSource = source
      ? versionLabel(source.appVersion, source.build)
      : null;
    const handlePress = () =>
      router.push(
        `/dev-benchmark/model?name=${encodeURIComponent(name)}` as Href
      );
    return (
      <BarRow
        key={entry.model.modelId}
        testID={`dev-benchmark-model-${entry.model.modelId}`}
        label={name}
        percent={score}
        valueText={`${score}`}
        secondary={speedLine(entry, record, recordSource)}
        delta={formatDelta(delta)}
        deltaPositive={delta === undefined ? undefined : delta >= 0}
        accessibilityLabel={`${name}, score ${score}. ${speedLine(entry, record, recordSource)}`}
        accessibilityHint="Opens the model"
        onPress={handlePress}
      />
    );
  };

  const renderFailed = (entry: ModelEntry) => (
    <BarRow
      key={entry.model.modelId}
      label={entry.model.modelName}
      percent={0}
      valueText="Failed"
      secondary={`Did not load: ${entry.model.loadError}`}
      accessibilityLabel={`${entry.model.modelName} did not load: ${entry.model.loadError}`}
    />
  );

  const renderSkipped = (entry: ModelEntry) => (
    <Text key={entry.model.modelId} style={styles.skipped}>
      {entry.model.modelName}: {entry.model.skippedReason}
    </Text>
  );

  return (
    <BenchmarkFrame title="Models" back testID="dev-benchmark-models">
      {run && <VersionCaption run={run} />}
      {scored.length > 0 && (
        <Card title="Score, best first">{scored.map(renderScored)}</Card>
      )}
      {failed.length > 0 && (
        <Card title="Did not load">{failed.map(renderFailed)}</Card>
      )}
      {skipped.length > 0 && (
        <Card title="Not tested">{skipped.map(renderSkipped)}</Card>
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    skipped: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
