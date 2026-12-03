import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { groupedProblems } from '../../utils/devBenchmark/problems';
import type { FailedTurn } from '../../utils/devBenchmark/report';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';
import { ProblemRow } from './ProblemRows';
import { TurnDetailModal } from './TurnDetailModal';
import { useBenchmarkData } from './useBenchmarkData';

export const ProblemsScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const { loaded } = useBenchmarkData();
  const [openTurn, setOpenTurn] = useState<FailedTurn | null>(null);
  const handleCloseTurn = () => setOpenTurn(null);
  const groups = groupedProblems(loaded?.problems ?? []);

  return (
    <BenchmarkFrame
      title="Problems"
      back
      testID="dev-benchmark-problems-screen"
    >
      {groups.length === 0 && (
        <Text testID="dev-benchmark-no-issues" style={styles.empty}>
          Nothing red or yellow.
        </Text>
      )}
      {groups.map((group) => (
        <Card
          key={group.heading}
          title={`${group.heading} (${group.items.length})`}
        >
          {group.items.map((item) => (
            <ProblemRow key={item.key} item={item} onOpenTurn={setOpenTurn} />
          ))}
        </Card>
      ))}
      <TurnDetailModal failedTurn={openTurn} onClose={handleCloseTurn} />
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    empty: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
  });
