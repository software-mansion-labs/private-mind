import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { CategoryId } from '../../utils/devBenchmark/categories';
import {
  heatmapOf,
  type HeatmapCell,
  type HeatmapRow,
} from '../../utils/devBenchmark/heatmap';
import type { FailedTurn } from '../../utils/devBenchmark/report';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { ProblemRow } from './ProblemRows';
import { TurnDetailModal } from './TurnDetailModal';
import { useBenchmarkData } from './useBenchmarkData';
import { scoreColor, withAlpha } from './verdictColor';

interface Selection {
  modelName: string;
  categoryId: CategoryId;
}

const NAME_COLUMN_WIDTH = 96;
const CELL_HEIGHT = 36;
const CELL_ALPHA = 0.18;
const SELECTED_BORDER = 2;
const MISSING_CELL = '—';

export const HeatmapScreen = () => {
  const { styles, theme } = useThemedStyles(createStyles);
  const { run, loaded } = useBenchmarkData();
  const [selection, setSelection] = useState<Selection | null>(null);
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const handleCloseTurn = () => setOpenTurn(null);

  if (!run || !loaded) {
    return (
      <BenchmarkFrame title="Model map" back testID="dev-benchmark-heatmap">
        <Text style={styles.text}>No benchmark run yet.</Text>
      </BenchmarkFrame>
    );
  }

  const { columns, rows } = heatmapOf(run);
  const titleOf = (id: CategoryId): string =>
    columns.find((column) => column.id === id)?.title ?? id;
  const failedTurns = selection
    ? loaded.problems.filter(
        (item) =>
          item.turn?.record.model === selection.modelName &&
          item.categories.includes(selection.categoryId)
      )
    : [];

  const renderCell = (row: HeatmapRow, cell: HeatmapCell) => {
    const handlePress = () =>
      setSelection({ modelName: row.modelName, categoryId: cell.categoryId });
    const selected =
      selection?.modelName === row.modelName &&
      selection.categoryId === cell.categoryId;
    const color =
      cell.percent === null
        ? theme.text.defaultTertiary
        : scoreColor(theme, cell.percent);
    const background =
      cell.percent === null
        ? theme.bg.softSecondary
        : withAlpha(color, CELL_ALPHA);
    const text = cell.percent === null ? MISSING_CELL : `${cell.percent}`;
    return (
      <Pressable
        key={cell.categoryId}
        testID={`dev-benchmark-heatmap-cell-${row.modelName}-${cell.categoryId}`}
        accessibilityRole="button"
        accessibilityLabel={`${row.modelName}, ${titleOf(cell.categoryId)}, ${cell.percent === null ? 'did not load' : `${cell.percent} percent`}`}
        accessibilityState={{ selected }}
        onPress={handlePress}
        style={({ pressed }) => [
          styles.cell,
          { backgroundColor: background },
          selected && { borderColor: theme.text.accent },
          pressed && pressedOpacity,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.cellText, { color }]}
        >
          {text}
        </Text>
      </Pressable>
    );
  };

  const renderRow = (row: HeatmapRow) => (
    <View key={row.modelName} style={styles.row}>
      <Text
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        numberOfLines={1}
        style={styles.modelName}
      >
        {row.modelName}
      </Text>
      {row.cells.map((cell) => renderCell(row, cell))}
    </View>
  );

  return (
    <BenchmarkFrame title="Model map" back testID="dev-benchmark-heatmap">
      <View style={styles.grid}>
        <View style={styles.row}>
          <View style={styles.modelName} />
          {columns.map((column) => (
            <Text
              key={column.id}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              numberOfLines={1}
              style={styles.columnTitle}
            >
              {column.shortTitle}
            </Text>
          ))}
        </View>
        {rows.map(renderRow)}
      </View>
      {selection && (
        <Card
          testID="dev-benchmark-heatmap-detail"
          title={`${selection.modelName} · ${titleOf(selection.categoryId)}`}
        >
          {failedTurns.length === 0 && (
            <Text style={styles.text}>No failed answers here.</Text>
          )}
          {failedTurns.map((item) => (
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
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
    grid: {
      gap: space.one,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.one,
    },
    modelName: {
      width: NAME_COLUMN_WIDTH,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.primary,
    },
    columnTitle: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xxs,
      color: theme.text.defaultTertiary,
    },
    cell: {
      flex: 1,
      height: CELL_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.six,
      borderWidth: SELECTED_BORDER,
      borderColor: 'transparent',
    },
    cellText: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xs,
    },
  });
