import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import { useRouter, type Href } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { previousFinishedRun } from '../../utils/devBenchmark/history';
import {
  formatDuration,
  formatPeakMemory,
} from '../../utils/devBenchmark/progress';
import { runDeviceKey } from '../../utils/devBenchmark/records';
import {
  importRecords,
  rebuildRecordsFromHistory,
  resetRecords,
} from '../../utils/devBenchmark/recordsActions';
import {
  copyForAiMarkdown,
  runStatusOf,
} from '../../utils/devBenchmark/report';
import {
  normalizedStandardScore,
  standardScore,
  suiteAccuracies,
} from '../../utils/devBenchmark/standard/results';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';
import { shortDate, versionLabel } from '../../utils/devBenchmark/versionLabel';
import SecondaryButton from '../SecondaryButton';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { NavRow } from './NavRow';
import { MODE_DESCRIPTIONS, MODE_LABELS } from './modeCopy';
import { ReverbResults } from './ReverbResults';
import { useBenchmarkData } from './useBenchmarkData';

const PREVIOUS_RUNS_SHOWN = 5;

const peakMemoryOf = (run: BenchmarkRun): number =>
  Math.max(0, ...run.models.map((model) => model.speed?.peakMemoryBytes ?? 0));

const durationOf = (run: BenchmarkRun): string =>
  run.finishedAt
    ? formatDuration(Date.parse(run.finishedAt) - Date.parse(run.startedAt))
    : 'not finished';

const standardScoreRows = (run: BenchmarkRun): Array<[string, string]> => {
  const score = standardScore(run);
  if (score === null) return [];
  return [
    ['Standard score', `${score}`],
    ['Standard score above chance', `${normalizedStandardScore(run) ?? '–'}`],
    ...suiteAccuracies(run).map((suite): [string, string] => [
      suite.title,
      `${Math.round(suite.accuracy ?? 0)}% (guessing ${Math.round(suite.chance * 100)}%)${suite.interval ? `, 95% ${Math.round(suite.interval.low)}-${Math.round(suite.interval.high)}%` : ''}`,
    ]),
  ];
};

const detailRows = (run: BenchmarkRun): Array<[string, string]> => {
  const peak = peakMemoryOf(run);
  return [
    ['Device', `${run.device.name}${run.simulator ? ' (simulator)' : ''}`],
    ['System', `${run.device.platform} ${run.device.osVersion}`],
    ['Memory', `${run.device.ramGB} GB RAM`],
    ['App', versionLabel(run.appVersion, run.build)],
    ['Mode', MODE_LABELS[run.mode]],
    ['Status', runStatusOf(run)],
    ['Seed', run.seed === undefined ? 'default' : `${run.seed}`],
    ['Started', run.startedAt],
    ['Duration', durationOf(run)],
    ['Search model', run.embeddingModel ?? 'unknown'],
    ['Peak memory', peak > 0 ? formatPeakMemory(peak) : 'not measured'],
    ...standardScoreRows(run),
  ];
};

export const DetailsScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const { run, loaded, regressions } = useBenchmarkData();
  const history = useDevBenchmarkStore((state) => state.history);
  const records = useDevBenchmarkStore((state) => state.records);
  const reportPath = useDevBenchmarkStore((state) => state.reportPath);

  const handleOpenHeatmap = () => router.push('/dev-benchmark/heatmap' as Href);
  const handleOpenModels = () => router.push('/dev-benchmark/models' as Href);

  const handleCopy = async () => {
    if (!run) return;
    await Clipboard.setStringAsync(
      copyForAiMarkdown(run, regressions, {
        comparison: loaded?.comparison,
        records,
      })
    );
    Toast.show({ type: 'defaultToast', text1: 'Copied the report for AI' });
  };

  const handleCopyRecords = async () => {
    await Clipboard.setStringAsync(JSON.stringify(records, null, 2));
    Toast.show({ type: 'defaultToast', text1: 'Copied the records' });
  };

  const handleImport = async () => {
    const imported = await importRecords(await Clipboard.getStringAsync());
    Toast.show({
      type: 'defaultToast',
      text1: imported ? 'Records merged' : 'No records on the clipboard',
    });
  };

  const handleRebuild = async () => {
    await rebuildRecordsFromHistory();
    Toast.show({ type: 'defaultToast', text1: 'Records rebuilt' });
  };

  const handleReset = () =>
    Alert.alert('Reset records?', 'Every reference is deleted. Reports stay.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: resetRecords },
    ]);

  const reference = run ? records.devices[runDeviceKey(run)] : undefined;
  const previous = run
    ? history
        .filter(
          (item) =>
            runStatusOf(item) === 'finished' &&
            runDeviceKey(item) === runDeviceKey(run) &&
            item.startedAt < run.startedAt
        )
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .slice(0, PREVIOUS_RUNS_SHOWN)
    : [];
  const compared = run ? previousFinishedRun(run, history) : null;

  const renderRow = ([label, value]: [string, string]) => (
    <View key={label} style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text selectable style={styles.value}>
        {value}
      </Text>
    </View>
  );

  return (
    <BenchmarkFrame title="Run details" back testID="dev-benchmark-details">
      {run && (
        <NavRow
          testID="dev-benchmark-open-models"
          label="Models"
          detail="ranked by score"
          hint="Opens the model leaderboard"
          onPress={handleOpenModels}
        />
      )}
      {run && (
        <NavRow
          testID="dev-benchmark-open-heatmap"
          label="Model map"
          detail="models by category"
          hint="Opens the grid of models and categories"
          onPress={handleOpenHeatmap}
        />
      )}
      {run && <Card title="Run">{detailRows(run).map(renderRow)}</Card>}
      {loaded?.score && (
        <Card title="Score parts">
          {renderRow(['Quality', `${loaded.score.quality}`])}
          {renderRow(['Performance', `${loaded.score.performance}`])}
          {renderRow(['Stability', `${loaded.score.stability}`])}
          {loaded.score.firstTryPassRate !== undefined &&
            renderRow([
              'First try pass rate',
              `${loaded.score.firstTryPassRate}%`,
            ])}
          {loaded.score.allModels &&
            renderRow(['All models score', `${loaded.score.allModels.total}`])}
          {renderRow([
            'Score version',
            `${loaded.score.scoreVersion} · ${loaded.score.basis ?? 'all'} models`,
          ])}
        </Card>
      )}
      {loaded && loaded.categories.length > 0 && (
        <Card testID="dev-benchmark-turn-counts" title="Turns passed">
          {loaded.categories.map((category) =>
            renderRow([
              category.title,
              `${category.passed}/${category.judged} turns`,
            ])
          )}
        </Card>
      )}
      {run?.reverb && <ReverbResults reverb={run.reverb} />}
      <Card title="Modes">
        <Text style={styles.text}>
          <Text style={styles.strong}>Quick</Text> {MODE_DESCRIPTIONS.quick}
        </Text>
        <Text style={styles.text}>
          <Text style={styles.strong}>Full</Text> {MODE_DESCRIPTIONS.full}
        </Text>
        <Text style={styles.text}>
          <Text style={styles.strong}>Standard</Text>{' '}
          {MODE_DESCRIPTIONS.standard}
        </Text>
        <Text style={styles.text}>
          <Text style={styles.strong}>Wide</Text> {MODE_DESCRIPTIONS.wide}
        </Text>
      </Card>
      <Card title="Records">
        <Text style={styles.text}>
          {reference
            ? `Reference for this device: score ${reference.score}, set in ${versionLabel(reference.appVersion, reference.build)} on ${shortDate(reference.updatedAt)}. Beating a reference raises it; 100% is the best result so far.`
            : 'No reference for this device yet. The first finished full run sets it.'}
        </Text>
        <SecondaryButton text="Copy records" onPress={handleCopyRecords} />
        <SecondaryButton text="Import from clipboard" onPress={handleImport} />
        <SecondaryButton
          text="Rebuild from saved reports"
          onPress={handleRebuild}
        />
        <SecondaryButton text="Reset records" onPress={handleReset} />
      </Card>
      {previous.length > 0 && (
        <Card title="Previous runs">
          {previous.map((item) =>
            renderRow([
              `${versionLabel(item.appVersion, item.build)}${item === compared ? ' · compared' : ''}`,
              `${item.score?.total ?? 'n/a'} · ${shortDate(item.startedAt)}`,
            ])
          )}
        </Card>
      )}
      {run && (
        <Card>
          <SecondaryButton
            testID="dev-benchmark-copy"
            text="Copy for AI"
            accessibilityRole="button"
            accessibilityHint="Copies the report as markdown for an AI assistant"
            onPress={handleCopy}
          />
          {reportPath && (
            <Text
              selectable
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              style={styles.text}
            >
              {reportPath}
            </Text>
          )}
        </Card>
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: space.three,
    },
    label: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
    value: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    strong: {
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
  });
