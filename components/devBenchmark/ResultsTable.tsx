import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import {
  failedTurnSentence,
  formatTokPerS,
  passedTurnCount,
  type FailedTurn,
} from '../../utils/devBenchmark/report';
import {
  formatTtft,
  modelsFailuresFirst,
  modelSummary,
  type ModelSummary,
} from '../../utils/devBenchmark/progress';
import type {
  BenchmarkRun,
  ModelResult,
  ScenarioResult,
} from '../../utils/devBenchmark/types';
import { verdictColor } from './verdictColor';

interface Props {
  run: BenchmarkRun;
  scenarioTitles: string[];
  failedTurns: FailedTurn[];
  onOpenTurn: (failedTurn: FailedTurn) => void;
}

const formatLoad = (model: ModelResult): string =>
  model.loadMs === undefined ? '–' : `${(model.loadMs / 1000).toFixed(1)} s`;

const scenarioLabel = (scenario: ScenarioResult): string =>
  `${passedTurnCount(scenario)}/${scenario.turns.length}`;

export const verdictLine = (model: ModelResult, summary: ModelSummary) => {
  if (summary.skipped) return `Not tested: ${model.skippedReason}`;
  if (summary.loadFailed) return `Did not load: ${model.loadError}`;
  if (summary.total === 0) return 'No turns yet';
  const parts = [`${summary.passed} passed`];
  if (summary.warned > 0) parts.push(`${summary.warned} warned`);
  if (summary.failed > 0) parts.push(`${summary.failed} failed`);
  return `${parts.join(' · ')} of ${summary.total} turns`;
};

export const ResultsTable = ({
  run,
  scenarioTitles,
  failedTurns,
  onOpenTurn,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState<string | null>(null);

  const renderScenarioRow = (model: ModelResult, title: string) => {
    const scenario = model.scenarios.find((item) => item.title === title);
    return (
      <View key={title} style={styles.scenarioRow}>
        <Text numberOfLines={1} style={styles.scenarioTitle}>
          {title}
        </Text>
        {scenario ? (
          <View
            style={[
              styles.score,
              { backgroundColor: verdictColor(theme, scenario.verdict) },
            ]}
          >
            <Text style={styles.scoreText}>{scenarioLabel(scenario)}</Text>
          </View>
        ) : (
          <Text style={[styles.score, styles.muted]}>–</Text>
        )}
      </View>
    );
  };

  const renderFailedTurn = (item: FailedTurn) => {
    const handlePress = () => onOpenTurn(item);
    const { record } = item;
    return (
      <Pressable
        key={`${record.scenario}-${record.turn}`}
        accessibilityRole="button"
        accessibilityLabel={`Open ${record.scenario} turn ${record.turn}`}
        onPress={handlePress}
        style={({ pressed }) => [styles.turnRow, pressed && pressedOpacity]}
      >
        <View
          style={[
            styles.dot,
            { backgroundColor: verdictColor(theme, record.severity) },
          ]}
        />
        <Text style={styles.turnText}>{failedTurnSentence(record)}</Text>
      </Pressable>
    );
  };

  const renderModel = (model: ModelResult) => {
    const summary = modelSummary(model);
    const isOpen = expanded === model.modelName;
    const handleToggle = () => setExpanded(isOpen ? null : model.modelName);
    const modelTurns = failedTurns.filter(
      (item) => item.record.model === model.modelName
    );
    const line = verdictLine(model, summary);
    return (
      <View key={model.modelId} style={styles.model}>
        <Pressable
          testID={`dev-benchmark-model-${model.modelId}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          accessibilityLabel={`${model.modelName}. ${line}.${summary.total > 0 ? ` Speed ${formatTokPerS(summary.tokPerS)} tokens per second, first token ${formatTtft(summary.ttftMs)}.` : ''}`}
          accessibilityHint="Shows the scenarios and failed turns"
          onPress={handleToggle}
          style={({ pressed }) => [
            styles.modelHeader,
            pressed && pressedOpacity,
          ]}
        >
          <View
            style={[
              styles.verdictBar,
              { backgroundColor: verdictColor(theme, model.verdict) },
            ]}
          />
          <View style={styles.modelBody}>
            <Text numberOfLines={2} style={styles.modelName}>
              {model.modelName}
            </Text>
            <Text
              style={[
                styles.verdictLine,
                summary.failed > 0 || summary.loadFailed
                  ? { color: theme.text.error }
                  : null,
              ]}
            >
              {line}
            </Text>
            {summary.total > 0 && (
              <Text
                maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                style={styles.metrics}
              >
                {formatTokPerS(summary.tokPerS)} tok/s · TTFT{' '}
                {formatTtft(summary.ttftMs)} · load {formatLoad(model)}
              </Text>
            )}
          </View>
        </Pressable>
        {isOpen && (
          <View style={styles.details}>
            {scenarioTitles.map((title) => renderScenarioRow(model, title))}
            {modelTurns.map(renderFailedTurn)}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.list}>
      {modelsFailuresFirst(run.models).map(renderModel)}
    </View>
  );
};

const VERDICT_BAR_WIDTH = 4;
const DOT_SIZE = 8;
const DOT_TOP_OFFSET = 6;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    list: {
      gap: space.two,
    },
    model: {
      borderRadius: radius.twelve,
      backgroundColor: theme.bg.group,
      overflow: 'hidden',
    },
    modelHeader: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: space.three,
      paddingRight: space.three,
    },
    verdictBar: {
      width: VERDICT_BAR_WIDTH,
    },
    modelBody: {
      flex: 1,
      gap: space.half,
      paddingVertical: space.three,
    },
    modelName: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    verdictLine: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    metrics: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultTertiary,
    },
    details: {
      gap: space.two,
      paddingHorizontal: space.four,
      paddingBottom: space.three,
    },
    scenarioRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    scenarioTitle: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    score: {
      minWidth: space.fourteen,
      borderRadius: radius.six,
      paddingVertical: space.one,
      paddingHorizontal: space.two,
      alignItems: 'center',
      textAlign: 'center',
    },
    scoreText: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.contrastPrimary,
    },
    muted: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
    turnRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.two,
      paddingVertical: space.one,
    },
    dot: {
      width: DOT_SIZE,
      height: DOT_SIZE,
      borderRadius: DOT_SIZE / 2,
      marginTop: DOT_TOP_OFFSET,
    },
    turnText: {
      flex: 1,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
  });
