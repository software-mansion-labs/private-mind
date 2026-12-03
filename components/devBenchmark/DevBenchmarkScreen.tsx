import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useVectorStore } from '../../context/VectorStoreContext';
import { useEmbeddingModelStore } from '../../store/embeddingModelStore';
import { useLLMStore } from '../../store/llmStore';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-toast-message';
import useDefaultHeader from '../../hooks/useDefaultHeader';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { Model } from '../../database/modelRepository';
import {
  useDevBenchmarkStore,
  type QueuedModelState,
} from '../../store/devBenchmarkStore';
import {
  copyForAiMarkdown,
  failedTurns,
  isModelTested,
  modelIssues,
  runStatusOf,
  type FailedTurn,
} from '../../utils/devBenchmark/report';
import {
  refreshResumableReport,
  runDevBenchmark,
  stopDevBenchmark,
} from '../../utils/devBenchmark/runner';
import { benchmarkLaunch } from '../../utils/devBenchmark/launchParams';
import { useStableCallback } from '../../hooks/useStableCallback';
import { DEV_BENCHMARK_SCENARIOS } from '../../utils/devBenchmark/scenarios';
import type { BenchmarkMode } from '../../utils/devBenchmark/types';
import { ModelSelector } from '../benchmark/ModelSelector';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { radius, space } from '../../constants/design-system';
import { FilterTabs, type ResultsFilter } from './FilterTabs';
import { RunProgress } from './RunProgress';
import { IssueList } from './IssueList';
import { ResultsTable } from './ResultsTable';
import { ReverbResults } from './ReverbResults';
import { ScoreSummary } from './ScoreSummary';
import { TurnDetailModal } from './TurnDetailModal';

const MODE_LABELS: Record<BenchmarkMode, string> = {
  quick: 'Quick',
  full: 'Full',
};

const MODE_DESCRIPTIONS: Record<BenchmarkMode, string> = {
  quick: 'tests one downloaded model on every scenario.',
  full: 'tests every built-in model this device can run and Reverb; missing models download one by one.',
};

const QUEUE_STATE_LABELS: Record<QueuedModelState, string> = {
  waiting: 'waiting for download',
  downloading: 'downloading',
  ready: 'queued',
  testing: 'testing',
  tested: 'tested',
  skipped: 'skipped',
};

const BENCHMARK_MODES: BenchmarkMode[] = ['quick', 'full'];

const SCENARIO_TITLES = DEV_BENCHMARK_SCENARIOS.map(
  (scenario) => scenario.title
);

export const DevBenchmarkScreen = () => {
  useDefaultHeader();
  const db = useSQLiteContext();
  const { styles } = useThemedStyles(createStyles);
  const status = useDevBenchmarkStore((state) => state.status);
  const activity = useDevBenchmarkStore((state) => state.activity);
  const run = useDevBenchmarkStore((state) => state.run);
  const queue = useDevBenchmarkStore((state) => state.queue);
  const regressions = useDevBenchmarkStore((state) => state.regressions);
  const reportPath = useDevBenchmarkStore((state) => state.reportPath);
  const { vectorStore, embeddings } = useVectorStore();
  const resumable = useDevBenchmarkStore((state) => state.resumable);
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
  const [mode, setMode] = useState<BenchmarkMode>(launch.mode);
  const [quickModel, setQuickModel] = useState<Model | undefined>();
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const [filter, setFilter] = useState<ResultsFilter>('all');

  const isBusy = status === 'running' || status === 'stopping';
  const canStart = !isBusy && (mode === 'full' || !!quickModel);
  useEffect(() => {
    if (!isBusy) refreshResumableReport();
  }, [isBusy]);

  const issues = useMemo(() => (run ? modelIssues(run) : []), [run]);
  const turns = useMemo(() => (run ? failedTurns(run) : []), [run]);
  const failureCount = issues.length + turns.length + regressions.length;

  const loadEmbeddingModelOnce = (load: () => Promise<unknown>) =>
    useLLMStore.getState().runWithModelOffloaded(
      async () => {
        try {
          await load();
        } finally {
          await embeddings?.unload();
        }
      },
      { restore: false }
    );

  const prepareEmbeddingModel = useStableCallback(
    async (): Promise<boolean> =>
      !!vectorStore &&
      useEmbeddingModelStore
        .getState()
        .ensureReady(vectorStore, loadEmbeddingModelOnce)
  );

  const handleStart = () =>
    runDevBenchmark({
      db,
      mode,
      quickModel: mode === 'quick' ? quickModel : undefined,
      prepareEmbeddingModel,
      vectorStore,
      embeddings,
      seed: launch.seed,
    });

  useEffect(() => {
    if (!launch.autostart || autostarted.current || isBusy || !vectorStore) {
      return;
    }
    autostarted.current = true;
    runDevBenchmark({
      db,
      mode: 'full',
      prepareEmbeddingModel,
      vectorStore,
      embeddings,
      seed: launch.seed,
      first: launch.first,
    });
  }, [launch, isBusy, vectorStore, embeddings, db, prepareEmbeddingModel]);

  const handleResume = () => {
    if (resumable) {
      runDevBenchmark({
        db,
        mode: 'full',
        resume: resumable,
        prepareEmbeddingModel,
        vectorStore,
        embeddings,
      });
    }
  };

  const handleCopy = async () => {
    if (!run) return;
    await Clipboard.setStringAsync(copyForAiMarkdown(run, regressions));
    Toast.show({ type: 'defaultToast', text1: 'Copied the report for AI' });
  };

  const handleCloseTurn = () => setOpenTurn(null);

  const renderModeOption = (option: BenchmarkMode) => {
    const handleSelect = () => setMode(option);
    const selected = mode === option;
    return (
      <Pressable
        key={option}
        testID={`dev-benchmark-mode-${option}`}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled: isBusy }}
        accessibilityLabel={`${MODE_LABELS[option]} mode. ${MODE_DESCRIPTIONS[option]}`}
        disabled={isBusy}
        onPress={handleSelect}
        style={({ pressed }) => [
          styles.modeOption,
          selected && styles.modeOptionSelected,
          pressed && styles.pressed,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.modeText, selected && styles.modeTextSelected]}
        >
          {MODE_LABELS[option]}
        </Text>
      </Pressable>
    );
  };

  const renderQueueEntry = (entry: {
    modelId: number;
    modelName: string;
    state: QueuedModelState;
  }) => (
    <Text key={entry.modelId} style={styles.caption}>
      {entry.modelName}: {QUEUE_STATE_LABELS[entry.state]}
    </Text>
  );

  const renderModeHint = (option: BenchmarkMode) => (
    <Text key={option} style={styles.caption}>
      <Text style={styles.hintMode}>{MODE_LABELS[option]}</Text>{' '}
      {MODE_DESCRIPTIONS[option]}
    </Text>
  );

  const renderSetup = () => (
    <View testID="dev-benchmark-setup" style={styles.card}>
      <View style={styles.modes}>{BENCHMARK_MODES.map(renderModeOption)}</View>
      {!run && BENCHMARK_MODES.map(renderModeHint)}
      {run && renderModeHint(mode)}
      {mode === 'quick' && (
        <ModelSelector model={quickModel} onSelect={setQuickModel} />
      )}
      <Text style={styles.caption}>
        Keep this screen open: the screen stays on while the benchmark runs, and
        every scenario uses a temporary chat that is deleted afterwards.
      </Text>
      <PrimaryButton
        testID="dev-benchmark-run"
        text="Run benchmark"
        accessibilityRole="button"
        accessibilityHint={MODE_DESCRIPTIONS[mode]}
        disabled={!canStart}
        onPress={handleStart}
      />
      {resumable && (
        <View style={styles.section}>
          <Text style={styles.caption}>
            The full run started {resumable.run.startedAt} did not finish (
            {runStatusOf(resumable.run)}).{' '}
            {resumable.run.models.filter(isModelTested).length} models are done.
            Resuming skips them and adds the rest to the same report.
          </Text>
          <SecondaryButton
            testID="dev-benchmark-resume"
            text="Resume full run"
            onPress={handleResume}
          />
        </View>
      )}
    </View>
  );

  const renderRunning = () =>
    run ? (
      <View style={styles.section}>
        <RunProgress
          run={run}
          queue={queue}
          activity={activity}
          stopping={status === 'stopping'}
          onStop={stopDevBenchmark}
        />
        {queue.length > 0 && (
          <View style={styles.queue}>{queue.map(renderQueueEntry)}</View>
        )}
      </View>
    ) : (
      <Text style={styles.activity}>{activity || 'Preparing'}</Text>
    );

  const renderResults = () => {
    if (!run) return null;
    return (
      <View style={styles.section}>
        <FilterTabs
          filter={filter}
          failureCount={failureCount}
          showReverb={!!run.reverb}
          onChange={setFilter}
        />
        {filter === 'all' && (
          <>
            <ResultsTable
              run={run}
              scenarioTitles={SCENARIO_TITLES}
              failedTurns={turns}
              onOpenTurn={setOpenTurn}
            />
            {run.reverb && <ReverbResults reverb={run.reverb} />}
          </>
        )}
        {filter === 'failures' && (
          <IssueList
            modelIssues={issues}
            failedTurns={turns}
            regressions={regressions}
            onOpenTurn={setOpenTurn}
          />
        )}
        {filter === 'reverb' && run.reverb && (
          <ReverbResults reverb={run.reverb} />
        )}
        <View style={styles.actions}>
          <SecondaryButton
            testID="dev-benchmark-copy"
            text="Copy for AI"
            accessibilityRole="button"
            accessibilityHint="Copies the report as markdown for an AI assistant"
            onPress={handleCopy}
          />
        </View>
        {reportPath && (
          <Text selectable style={styles.caption}>
            {reportPath}
          </Text>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {run && <ScoreSummary run={run} status={status} />}
        {isBusy && renderRunning()}
        {renderResults()}
        {!isBusy && renderSetup()}
      </ScrollView>
      <TurnDetailModal failedTurn={openTurn} onClose={handleCloseTurn} />
    </View>
  );
};

const MODE_HEIGHT = 40;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    content: {
      gap: space.four,
      padding: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
    card: {
      gap: space.three,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    modes: {
      flexDirection: 'row',
      gap: space.two,
    },
    modeOption: {
      flex: 1,
      height: MODE_HEIGHT,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.softSecondary,
    },
    modeOptionSelected: {
      backgroundColor: theme.bg.main,
    },
    modeText: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    modeTextSelected: {
      color: theme.text.onBrand,
    },
    pressed: {
      opacity: 0.6,
    },
    section: {
      gap: space.three,
    },
    queue: {
      gap: space.one,
    },
    actions: {
      gap: space.two,
    },
    activity: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    hintMode: {
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    caption: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
