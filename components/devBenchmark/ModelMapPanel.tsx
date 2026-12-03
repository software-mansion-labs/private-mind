import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import type { Heatmap } from '../../utils/devBenchmark/heatmap';
import type { FailedTurn } from '../../utils/devBenchmark/report';
import type { ProblemItem } from '../../utils/devBenchmark/problems';
import type { CategoryId } from '../../utils/devBenchmark/categories';
import { Card } from './Card';
import { MAP_ROW_LIMIT, ModelMap, type MapSelection } from './ModelMap';
import { ProblemRow } from './ProblemRows';
import { TurnDetailModal } from './TurnDetailModal';

interface Props {
  heatmap: Heatmap;
  problems: ProblemItem[];
  title?: string;
  compact?: boolean;
  limited?: boolean;
}

export const ModelMapPanel = ({
  heatmap,
  problems,
  title,
  compact = false,
  limited = false,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const handleCloseTurn = () => setOpenTurn(null);
  const handleOpenAll = () => router.push('/dev-benchmark/models' as Href);
  const handleOpenModel = (name: string) =>
    router.push(
      `/dev-benchmark/model?name=${encodeURIComponent(name)}` as Href
    );

  const titleOf = (id: CategoryId): string =>
    heatmap.columns.find((column) => column.id === id)?.title ?? id;
  const failedTurns = selection
    ? problems.filter(
        (item) =>
          item.turn?.record.model === selection.modelName &&
          item.categories.includes(selection.categoryId)
      )
    : [];

  const map = (
    <ModelMap
      heatmap={heatmap}
      selection={selection}
      onSelectCell={setSelection}
      onOpenModel={handleOpenModel}
      rowLimit={limited ? MAP_ROW_LIMIT : undefined}
      onOpenAll={handleOpenAll}
      compact={compact}
    />
  );

  return (
    <>
      {title ? (
        <Card testID="dev-benchmark-model-map" title={title}>
          {map}
        </Card>
      ) : (
        map
      )}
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
    </>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    text: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
