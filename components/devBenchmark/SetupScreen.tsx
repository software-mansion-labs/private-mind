import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { Model } from '../../database/modelRepository';
import { isModelTested, runStatusOf } from '../../utils/devBenchmark/report';
import type { BenchmarkMode } from '../../utils/devBenchmark/types';
import { ModelSelector } from '../benchmark/ModelSelector';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { MODE_DESCRIPTIONS, MODE_LABELS } from './modeCopy';
import { useBenchmarkControls } from './useBenchmarkControls';

const BENCHMARK_MODES: BenchmarkMode[] = ['quick', 'full', 'wide'];
const MODE_HEIGHT = 40;

export const SetupScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const controls = useBenchmarkControls();
  const [mode, setMode] = useState<BenchmarkMode>('full');
  const [quickModel, setQuickModel] = useState<Model | undefined>();
  const { isBusy, resumable } = controls;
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
          pressed && pressedOpacity,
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

  return (
    <BenchmarkFrame title="New run" back testID="dev-benchmark-setup">
      <Card>
        <View style={styles.modes}>
          {BENCHMARK_MODES.map(renderModeOption)}
        </View>
        <Text style={styles.caption}>{MODE_DESCRIPTIONS[mode]}</Text>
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
            A full run from {resumable.run.startedAt} did not finish (
            {runStatusOf(resumable.run)});{' '}
            {resumable.run.models.filter(isModelTested).length} models are done.
          </Text>
          <SecondaryButton
            testID="dev-benchmark-resume"
            text="Resume full run"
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
    caption: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
