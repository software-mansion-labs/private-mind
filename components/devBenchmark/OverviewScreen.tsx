import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import DeviceInfo from 'react-native-device-info';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import type { CategoryScore } from '../../utils/devBenchmark/categories';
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
import { shortDate, versionLabel } from '../../utils/devBenchmark/versionLabel';
import type { DeviceRecord } from '../../utils/devBenchmark/records';
import type { BenchmarkRun } from '../../utils/devBenchmark/types';
import PrimaryButton from '../PrimaryButton';
import { BarRow } from './BarRow';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { NavRow } from './NavRow';
import { ProblemsCard } from './ProblemsCard';
import { RunProgress } from './RunProgress';
import { RunStateCard } from './RunStateCard';
import { ScoreHero } from './ScoreHero';
import { useBenchmarkControls } from './useBenchmarkControls';
import { useBenchmarkData } from './useBenchmarkData';

const sameVersion = (a: BenchmarkRun, b: BenchmarkRun): boolean =>
  a.appVersion === b.appVersion && a.build === b.build;

const previousLabelOf = (run: BenchmarkRun, previous: BenchmarkRun): string =>
  sameVersion(run, previous)
    ? shortDate(previous.startedAt)
    : versionLabel(previous.appVersion, previous.build);

const versionLineOf = (
  run: BenchmarkRun,
  previous: BenchmarkRun | null
): string => {
  const current = `this run: ${versionLabel(run.appVersion, run.build)}`;
  if (!previous) return current;
  return sameVersion(run, previous)
    ? `${current} · previous run: ${shortDate(previous.startedAt)}`
    : `${current} · previous: ${versionLabel(previous.appVersion, previous.build)}`;
};

const recordSourceLineOf = (
  reference: DeviceRecord | null | undefined
): string | null => {
  if (!reference?.appVersion) return null;
  const date = shortDate(reference.updatedAt);
  return `record set in ${versionLabel(reference.appVersion, reference.build)}${date ? ` · ${date}` : ''}`;
};

const categorySecondary = (
  category: CategoryScore,
  record: number | null
): string | undefined => {
  if (category.models.length === 0) return undefined;
  const turns = `${category.passed}/${category.judged} turns`;
  return record === null ? turns : `${turns} · ${record}% of record`;
};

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
  }>();
  const launch = useMemo(
    () =>
      benchmarkLaunch({
        mode: params.mode,
        seed: params.seed,
        autostart: params.autostart,
        first: params.first,
      }),
    [params.mode, params.seed, params.autostart, params.first]
  );
  const autostarted = useRef(false);
  const { isBusy, ready, startRun } = controls;

  useEffect(() => {
    if (!isBusy) refreshResumableReport();
  }, [isBusy]);

  useEffect(() => {
    if (!launch.autostart || autostarted.current || isBusy || !ready) return;
    autostarted.current = true;
    startRun({ mode: launch.mode, seed: launch.seed, first: launch.first });
  }, [launch, isBusy, ready, startRun]);

  const open = (path: string) => () => router.push(path as Href);
  const handleOpenSetup = open('/dev-benchmark/setup');
  const handleOpenModels = open('/dev-benchmark/models');
  const handleOpenProblems = open('/dev-benchmark/problems');
  const handleOpenDetails = open('/dev-benchmark/details');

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

  const { score, categories, comparison, reference, problems, entries } =
    loaded;
  const phase: RunPhase = runPhase(run, status, resumable);
  const handleDiscard = () => {
    discardPausedRun();
  };
  const simulator = run.simulator === true || DeviceInfo.isEmulatorSync();
  const breaks = run.records?.broken ?? null;
  const previousRun = comparison?.previous ?? null;
  const previousLabel = previousRun ? previousLabelOf(run, previousRun) : null;
  const renderCategory = (category: CategoryScore) => {
    const handlePress = open(`/dev-benchmark/category?id=${category.id}`);
    const percent = Math.round(category.percent);
    const delta = comparison?.categoryDeltas[category.id];
    const record = percentOfRecord(percent, reference?.categories[category.id]);
    const secondary = categorySecondary(category, record);
    return (
      <BarRow
        key={category.id}
        testID={`dev-benchmark-category-${category.id}`}
        label={category.title}
        percent={percent}
        valueText={`${percent}%`}
        secondary={secondary}
        delta={formatDelta(delta)}
        deltaPositive={delta === undefined ? undefined : delta >= 0}
        accessibilityLabel={`${category.title}, ${percent} percent${delta ? `, ${formatDelta(delta)} against the previous run` : ''}`}
        accessibilityHint="Opens the category"
        onPress={handlePress}
      />
    );
  };

  return (
    <BenchmarkFrame title="Dev benchmark" testID="dev-benchmark-overview">
      <ScoreHero
        total={score.total}
        statusLabel={PHASE_LABELS[phase]}
        recordPercent={percentOfRecord(score.total, reference?.score)}
        recordValue={reference?.score ?? null}
        delta={comparison?.scoreDelta ?? null}
        previousLabel={previousLabel}
        comparisonPending={loaded.comparisonPending}
        newRecord={!!breaks?.score}
        firstReference={breaks?.firstReference ?? false}
        deviceLine={run.device.name}
        versionLine={versionLineOf(run, comparison?.previous ?? null)}
        recordSourceLine={recordSourceLineOf(reference)}
        simulator={simulator}
      />
      {!isBusy && (phase === 'paused' || phase === 'interrupted') && (
        <RunStateCard
          phase={phase}
          detail={pausedAtText(run, queue)}
          canResume={canResume(phase) && !!resumable}
          onResume={controls.resumeRun}
          onDiscard={handleDiscard}
        />
      )}
      {isBusy && (
        <RunProgress
          run={run}
          queue={queue}
          activity={activity}
          stopping={stopping}
          onStop={stopDevBenchmark}
        />
      )}
      {categories.length > 0 && (
        <Card testID="dev-benchmark-categories" title="Categories">
          {categories.map(renderCategory)}
        </Card>
      )}
      <ProblemsCard items={problems} onSeeAll={handleOpenProblems} />
      {entries.length > 0 && (
        <NavRow
          testID="dev-benchmark-open-models"
          label="Models"
          detail={`${entries.length}`}
          onPress={handleOpenModels}
        />
      )}
      <NavRow
        testID="dev-benchmark-open-details"
        label="Run details"
        onPress={handleOpenDetails}
      />
      {!isBusy && (
        <NavRow
          testID="dev-benchmark-open-setup"
          label="Start a new run"
          detail={resumable ? 'resume available' : undefined}
          onPress={handleOpenSetup}
        />
      )}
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
  });
