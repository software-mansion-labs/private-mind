import { isSuiteOnlyMode } from '../../utils/devBenchmark/modePlan';
import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import DeviceInfo from 'react-native-device-info';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import type { CategoryScore } from '../../utils/devBenchmark/categories';
import { heatmapOf } from '../../utils/devBenchmark/heatmap';
import { formatDelta } from '../../utils/devBenchmark/delta';
import { benchmarkLaunch } from '../../utils/devBenchmark/launchParams';
import { percentOfRecord } from '../../utils/devBenchmark/records';
import {
  discardPausedRun,
  refreshResumableReport,
  stopDevBenchmark,
} from '../../utils/devBenchmark/runner';
import {
  canResume,
  pausedAtText,
  PHASE_LABELS,
  runPhase,
  type RunPhase,
} from '../../utils/devBenchmark/runPhase';
import { versionLabel } from '../../utils/devBenchmark/versionLabel';
import type { DeviceRecord } from '../../utils/devBenchmark/records';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';
import type { GateScore } from '../../utils/devBenchmark/score';
import type { SuiteAccuracy } from '../../utils/devBenchmark/standard/results';
import PrimaryButton from '../PrimaryButton';
import { NavRow } from './NavRow';
import { ActionBar } from './ActionBar';
import { BenchmarkFrame } from './BenchmarkFrame';
import { CategoryTile } from './CategoryTile';
import { MODE_LABELS } from './modeCopy';
import { ModelMapPanel } from './ModelMapPanel';
import { ProblemsSummary } from './ProblemsSummary';
import { RunProgress } from './RunProgress';
import { RunStateCard } from './RunStateCard';
import {
  GATE_NAMES,
  ScoreHero,
  STANDARD_NAMES,
  type HeroPart,
} from './ScoreHero';
import { TileLegend } from './TileLegend';
import { useBenchmarkControls } from './useBenchmarkControls';
import { useBenchmarkData } from './useBenchmarkData';

const recordLineOf = (
  reference: DeviceRecord | null | undefined
): string | null =>
  reference?.appVersion
    ? `record ${reference.score} in ${versionLabel(reference.appVersion, reference.build)}`
    : null;

const versionLineOf = (run: BenchmarkRun, simulator: boolean): string =>
  `this run ${versionLabel(run.appVersion, run.build)} · ${MODE_LABELS[run.mode]}${simulator ? ' · simulator' : ''}`;

const FULL_PERCENT = 100;

const gateParts = (score: GateScore): HeroPart[] => [
  { key: 'quality', title: 'Quality', value: score.quality },
  { key: 'speed', title: 'Speed', value: score.performance },
  { key: 'stability', title: 'Stability', value: score.stability },
  ...(score.firstTryPassRate === undefined
    ? []
    : [
        {
          key: 'firstTry',
          title: 'First try',
          value: score.firstTryPassRate,
          unit: '%',
          note: 'turns passed without a retry',
        },
      ]),
  ...(score.allModels
    ? [
        {
          key: 'allModels',
          title: 'All models',
          value: score.allModels.total,
          note: `informational · score v${score.scoreVersion}, ${basisLabelOf(score)}`,
        },
      ]
    : []),
];

const basisLabelOf = (score: GateScore): string =>
  score.basis === 'reference'
    ? `${score.referenceModels?.length ?? 0} reference models`
    : 'all models, no reference model ran';

const suiteParts = (suites: SuiteAccuracy[]): HeroPart[] =>
  suites.flatMap((suite) =>
    suite.accuracy === null
      ? []
      : [
          {
            key: suite.suite,
            title: suite.title,
            value: Math.round(suite.accuracy),
            unit: '%',
            note: `guessing ${Math.round(suite.chance * FULL_PERCENT)}%`,
          },
        ]
  );

const TILE_COLUMNS = 2;

const inRows = <T,>(items: T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / TILE_COLUMNS) }, (_, row) =>
    items.slice(row * TILE_COLUMNS, (row + 1) * TILE_COLUMNS)
  );

export const OverviewScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const data = useBenchmarkData();
  const controls = useBenchmarkControls();
  const activity = useDevBenchmarkStore((state) => state.activity);
  const queue = useDevBenchmarkStore((state) => state.queue);
  const params = useLocalSearchParams<{
    mode?: string;
    seed?: string;
    autostart?: string;
    first?: string;
    web?: string;
  }>();
  const launch = useMemo(
    () =>
      benchmarkLaunch({
        mode: params.mode,
        seed: params.seed,
        autostart: params.autostart,
        first: params.first,
        web: params.web,
      }),
    [params.mode, params.seed, params.autostart, params.first, params.web]
  );
  const autostarted = useRef(false);
  const { isBusy, ready, startRun } = controls;

  useEffect(() => {
    if (!isBusy) refreshResumableReport();
  }, [isBusy]);

  useEffect(() => {
    if (!launch.autostart || autostarted.current || isBusy || !ready) return;
    autostarted.current = true;
    startRun({
      mode: launch.mode,
      seed: launch.seed,
      first: launch.first,
      webSource: launch.webSource,
    });
  }, [launch, isBusy, ready, startRun]);

  const open = (path: string) => () => router.push(path as Href);
  const handleOpenSetup = open('/dev-benchmark/setup');
  const handleOpenProblems = open('/dev-benchmark/problems');
  const handleOpenDetails = open('/dev-benchmark/details');
  const handleOpenTrend = open('/dev-benchmark/trend');
  const handleOpenRelease = open('/dev-benchmark/release');
  const handleOpenExtended = open('/dev-benchmark/extended');

  const { run, loaded, status } = data;
  const stopping = status === 'stopping';
  const resumable = controls.resumable;

  if (!run || !loaded) {
    return (
      <BenchmarkFrame title="Dev benchmark" testID="dev-benchmark-overview">
        {isBusy ? (
          <Text style={styles.empty}>{activity || 'Preparing'}</Text>
        ) : (
          <>
            <Text style={styles.empty}>No benchmark run yet.</Text>
            <PrimaryButton
              testID="dev-benchmark-start"
              text="Start"
              accessibilityRole="button"
              onPress={handleOpenSetup}
            />
          </>
        )}
      </BenchmarkFrame>
    );
  }

  const { score, standard, categories, comparison, reference, problems } =
    loaded;
  const isStandard = isSuiteOnlyMode(run.mode);
  const phase: RunPhase = runPhase(run, status, resumable);
  const handleDiscard = () => {
    discardPausedRun();
  };
  const map = heatmapOf(run);
  const simulator = run.simulator === true || DeviceInfo.isEmulatorSync();
  const breaks = run.records?.broken ?? null;
  const renderCategory = (category: CategoryScore) => {
    const handlePress = open(`/dev-benchmark/category?id=${category.id}`);
    const percent = Math.round(category.percent);
    const delta = comparison?.categoryDeltas[category.id];
    const previousPercent = delta === undefined ? null : percent - delta;
    return (
      <CategoryTile
        key={category.id}
        testID={`dev-benchmark-category-${category.id}`}
        title={category.title}
        percent={percent}
        delta={formatDelta(delta)}
        deltaPositive={delta === undefined ? undefined : delta >= 0}
        recordPercent={reference?.categories[category.id] ?? null}
        previousPercent={previousPercent}
        accessibilityLabel={`${category.title}, ${percent} percent${delta ? `, ${formatDelta(delta)} against the previous run` : ''}`}
        onPress={handlePress}
      />
    );
  };
  const renderTileRow = (row: CategoryScore[]) => (
    <View key={row[0]!.id} style={styles.tileRow}>
      {row.map(renderCategory)}
      {row.length < TILE_COLUMNS && <View style={styles.tileSpacer} />}
    </View>
  );
  const showResume = !isBusy && canResume(phase) && !!resumable;
  const paused = !isBusy && (phase === 'paused' || phase === 'interrupted');

  const renderAction = () => {
    if (isBusy) {
      return (
        <RunProgress
          run={run}
          queue={queue}
          activity={activity}
          stopping={stopping}
          onStop={stopDevBenchmark}
        />
      );
    }
    if (paused) {
      return (
        <RunStateCard
          phase={phase}
          detail={pausedAtText(run, queue)}
          canResume={showResume}
          onResume={controls.resumeRun}
          onDiscard={handleDiscard}
        />
      );
    }
    return (
      <PrimaryButton
        testID="dev-benchmark-open-setup"
        text="New run"
        accessibilityRole="button"
        accessibilityHint="Chooses the mode and starts a benchmark run"
        onPress={handleOpenSetup}
      />
    );
  };

  return (
    <BenchmarkFrame
      title="Dev benchmark"
      testID="dev-benchmark-overview"
      headerAction={
        <Pressable
          testID="dev-benchmark-open-details"
          accessibilityRole="button"
          accessibilityLabel="Run details"
          hitSlop={space.two}
          onPress={handleOpenDetails}
          style={({ pressed }) => pressed && pressedOpacity}
        >
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.details}
          >
            Details
          </Text>
        </Pressable>
      }
      footer={
        <ActionBar testID="dev-benchmark-action-bar">
          {renderAction()}
        </ActionBar>
      }
    >
      <ScoreHero
        names={score ? GATE_NAMES : STANDARD_NAMES}
        total={score ? score.total : (standard?.score ?? 0)}
        withRecords={!!score}
        extraLine={
          score && standard?.score != null
            ? `Standard score ${standard.score}%`
            : null
        }
        statusLabel={PHASE_LABELS[phase]}
        recordPercent={
          score ? percentOfRecord(score.total, reference?.score) : null
        }
        delta={comparison?.scoreDelta ?? null}
        comparisonPending={loaded.comparisonPending}
        newRecord={!!breaks?.score}
        firstReference={breaks?.firstReference ?? false}
        versionLine={versionLineOf(run, simulator)}
        recordLine={recordLineOf(reference)}
        parts={score ? gateParts(score) : suiteParts(standard?.suites ?? [])}
      />
      {categories.length > 0 && (
        <>
          {(!isStandard || !!reference || !!comparison) && <TileLegend />}
          <View testID="dev-benchmark-categories" style={styles.tiles}>
            {inRows(categories).map(renderTileRow)}
          </View>
        </>
      )}
      <ProblemsSummary items={problems} onOpen={handleOpenProblems} />
      {map.rows.length > 0 && (
        <ModelMapPanel
          title="Models"
          heatmap={map}
          problems={problems}
          compact
          limited
        />
      )}
      {run.mode === 'extended' && (
        <NavRow
          testID="dev-benchmark-open-extended"
          label="Extended results"
          hint="Opens speed protocol, memory, reading, long context and the other extended suites"
          onPress={handleOpenExtended}
        />
      )}
      {run.mode === 'release' && (
        <NavRow
          testID="dev-benchmark-open-release"
          label="Release check"
          hint="Opens the PASS or FAIL verdict against the previous run"
          onPress={handleOpenRelease}
        />
      )}
      <NavRow
        testID="dev-benchmark-open-trend"
        label="Compare versions"
        hint="Opens the score of each app version"
        onPress={handleOpenTrend}
      />
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    empty: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.defaultSecondary,
    },
    details: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.accent,
    },
    tiles: {
      gap: space.three,
    },
    tileRow: {
      flexDirection: 'row',
      gap: space.three,
    },
    tileSpacer: {
      flex: 1,
    },
  });
