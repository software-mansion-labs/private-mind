import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { Model } from '../../database/modelRepository';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import { useModelStore } from '../../store/modelStore';
import {
  estimateRunMs,
  formatEstimate,
  medianTurnMs,
} from '../../utils/devBenchmark/estimate';
import {
  benchmarkableModels,
  modelsForMode,
} from '../../utils/devBenchmark/inventory';
import { isModelTested, runStatusOf } from '../../utils/devBenchmark/report';
import { getDeviceMemoryGB } from '../../utils/modelCompatibility';
import type { BenchmarkMode } from '../../utils/devBenchmark/types';
import { ModelSelector } from '../benchmark/ModelSelector';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { MODE_DESCRIPTIONS, MODE_LABELS } from './modeCopy';
import { useBenchmarkControls } from './useBenchmarkControls';

const BENCHMARK_MODES: BenchmarkMode[] = [
  'quick',
  'release',
  'full',
  'standard',
  'wide',
  'extended',
];
const MODE_MIN_HEIGHT = 64;
const SELECTED_BORDER = 2;

export const SetupScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const controls = useBenchmarkControls();
  const [mode, setMode] = useState<BenchmarkMode>('full');
  const [quickModel, setQuickModel] = useState<Model | undefined>();
  const { isBusy, resumable } = controls;
  const history = useDevBenchmarkStore((state) => state.history);
  const models = useModelStore((state) => state.models);
  const deviceId = useDevBenchmarkStore((state) => state.run?.device.id);
  const turnMs = useMemo(
    () => (deviceId ? medianTurnMs(history, deviceId) : null),
    [history, deviceId]
  );
  const benchmarkable = useMemo(() => benchmarkableModels(models), [models]);
  const durationOf = (option: BenchmarkMode): string =>
    formatEstimate(
      estimateRunMs({
        mode: option,
        modelCount: modelsForMode(option, benchmarkable).length,
        ramGB: getDeviceMemoryGB(),
        turnMs,
      })
    );
  const canStart = !isBusy && (mode !== 'quick' || !!quickModel);

  const handleStart = () => {
    controls.startRun({ mode, quickModel });
    router.back();
  };

  const handleResume = () => {
    controls.resumeRun();
    router.back();
  };

  const renderModeOption = (option: BenchmarkMode) => {
    const handleSelect = () => setMode(option);
    const selected = mode === option;
    const duration = durationOf(option);
    return (
      <Pressable
        key={option}
        testID={`dev-benchmark-mode-${option}`}
        accessibilityRole="radio"
        accessibilityState={{ selected, disabled: isBusy }}
        accessibilityLabel={`${MODE_LABELS[option]}. ${MODE_DESCRIPTIONS[option]} ${duration} on this device.`}
        disabled={isBusy}
        onPress={handleSelect}
        style={({ pressed }) => [
          styles.modeOption,
          selected && styles.modeOptionSelected,
          pressed && pressedOpacity,
        ]}
      >
        <View style={styles.modeTop}>
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.modeText}
          >
            {MODE_LABELS[option]}
          </Text>
          <Text
            testID={`dev-benchmark-mode-${option}-duration`}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.duration}
          >
            {duration}
          </Text>
        </View>
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.caption}
        >
          {MODE_DESCRIPTIONS[option]}
        </Text>
      </Pressable>
    );
  };

  return (
    <BenchmarkFrame title="New run" back testID="dev-benchmark-setup">
      <Card>
        <View accessibilityRole="radiogroup" style={styles.modes}>
          {BENCHMARK_MODES.map(renderModeOption)}
        </View>
        {mode === 'quick' && (
          <ModelSelector model={quickModel} onSelect={setQuickModel} />
        )}
        <PrimaryButton
          testID="dev-benchmark-run"
          text="Run benchmark"
          accessibilityRole="button"
          accessibilityHint={MODE_DESCRIPTIONS[mode]}
          disabled={!canStart}
          onPress={handleStart}
        />
      </Card>
      {resumable && (
        <Card>
          <Text style={styles.caption}>
            A run from {resumable.run.startedAt} did not finish (
            {runStatusOf(resumable.run)});{' '}
            {resumable.run.models.filter(isModelTested).length} models are done.
          </Text>
          <SecondaryButton
            testID="dev-benchmark-resume"
            text="Resume run"
            onPress={handleResume}
          />
        </Card>
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    modes: {
      gap: space.three,
    },
    modeOption: {
      minHeight: MODE_MIN_HEIGHT,
      gap: space.one,
      padding: space.three,
      borderRadius: radius.twelve,
      borderWidth: SELECTED_BORDER,
      borderColor: 'transparent',
      backgroundColor: theme.bg.softSecondary,
    },
    modeOptionSelected: {
      borderColor: theme.bg.main,
    },
    modeTop: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'space-between',
    },
    modeText: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    duration: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    caption: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
