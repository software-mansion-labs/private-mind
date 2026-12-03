import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import type { CategoryId } from '../../utils/devBenchmark/categories';
import type {
  Heatmap,
  HeatmapCell,
  HeatmapRow,
} from '../../utils/devBenchmark/heatmap';
import { scoreColor, withAlpha } from './verdictColor';

export interface MapSelection {
  modelName: string;
  categoryId: CategoryId;
}

interface Props {
  heatmap: Heatmap;
  selection: MapSelection | null;
  onSelectCell: (selection: MapSelection) => void;
  onOpenModel: (modelName: string) => void;
  rowLimit?: number;
  onOpenAll?: () => void;
  compact?: boolean;
}

export const MAP_ROW_LIMIT = 8;

const NAME_WIDTH = 96;
const COMPACT_NAME_WIDTH = 68;
const OVERALL_WIDTH = 36;
const CELL_HEIGHT = 36;
const CELL_ALPHA = 0.18;
const OVERALL_ALPHA = 0.28;
const BORDER = 2;
const NAME_LINES = 2;
const MISSING_CELL = '—';

export const ModelMap = ({
  heatmap,
  selection,
  onSelectCell,
  onOpenModel,
  rowLimit,
  onOpenAll,
  compact = false,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const { columns, rows } = heatmap;
  const shown = rowLimit === undefined ? rows : rows.slice(0, rowLimit);
  const hidden = rows.length - shown.length;
  const nameStyle = [styles.modelName, compact && styles.modelNameCompact];
  const titleOf = (id: CategoryId): string =>
    columns.find((column) => column.id === id)?.title ?? id;

  const renderOverall = (row: HeatmapRow) => {
    const handlePress = () => onOpenModel(row.modelName);
    const color =
      row.score === null
        ? theme.text.defaultTertiary
        : scoreColor(theme, row.score);
    const background =
      row.score === null
        ? theme.bg.softSecondary
        : withAlpha(color, OVERALL_ALPHA);
    return (
      <Pressable
        testID={`dev-benchmark-map-overall-${row.modelName}`}
        accessibilityRole="button"
        accessibilityLabel={`${row.modelName}, overall ${row.score === null ? 'did not load' : `${row.score} points`}`}
        accessibilityHint="Opens the model"
        onPress={handlePress}
        style={({ pressed }) => [
          styles.overall,
          { backgroundColor: background, borderColor: color },
          pressed && pressedOpacity,
        ]}
      >
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={[styles.overallText, { color }]}
        >
          {row.score === null ? MISSING_CELL : `${row.score}`}
        </Text>
      </Pressable>
    );
  };

  const renderCell = (row: HeatmapRow, cell: HeatmapCell) => {
    const handlePress = () =>
      onSelectCell({ modelName: row.modelName, categoryId: cell.categoryId });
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
          {cell.percent === null ? MISSING_CELL : `${cell.percent}`}
        </Text>
      </Pressable>
    );
  };

  const renderRow = (row: HeatmapRow) => {
    const handleOpenModel = () => onOpenModel(row.modelName);
    return (
      <View key={row.modelName} style={styles.row}>
        <Pressable
          testID={`dev-benchmark-map-model-${row.modelName}`}
          accessibilityRole="button"
          accessibilityLabel={row.modelName}
          accessibilityHint="Opens the model"
          onPress={handleOpenModel}
          style={({ pressed }) => [nameStyle, pressed && pressedOpacity]}
        >
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            numberOfLines={NAME_LINES}
            style={styles.modelNameText}
          >
            {row.modelName}
          </Text>
        </Pressable>
        {renderOverall(row)}
        {row.cells.map((cell) => renderCell(row, cell))}
      </View>
    );
  };

  return (
    <View testID="dev-benchmark-map" style={styles.grid}>
      <View style={styles.row}>
        <View style={nameStyle} />
        <Text
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          numberOfLines={1}
          style={[styles.columnTitle, styles.overallTitle]}
        >
          All
        </Text>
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
      {shown.map(renderRow)}
      {hidden > 0 && onOpenAll && (
        <Pressable
          testID="dev-benchmark-open-models"
          accessibilityRole="button"
          accessibilityLabel={`All models, ${rows.length}`}
          onPress={onOpenAll}
          style={({ pressed }) => pressed && pressedOpacity}
        >
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.all}
          >
            {`All models (${rows.length}) ›`}
          </Text>
        </Pressable>
      )}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    grid: {
      gap: space.one,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.half,
    },
    modelName: {
      width: NAME_WIDTH,
      justifyContent: 'center',
      minHeight: CELL_HEIGHT,
    },
    modelNameCompact: {
      width: COMPACT_NAME_WIDTH,
    },
    modelNameText: {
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
    overallTitle: {
      flex: 0,
      width: OVERALL_WIDTH,
      fontFamily: fontFamily.bold,
    },
    overall: {
      width: OVERALL_WIDTH,
      height: CELL_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.six,
      borderWidth: BORDER,
    },
    overallText: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.sm,
    },
    cell: {
      flex: 1,
      height: CELL_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.six,
      borderWidth: BORDER,
      borderColor: 'transparent',
    },
    cellText: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xxs,
    },
    all: {
      paddingTop: space.one,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.accent,
    },
  });
