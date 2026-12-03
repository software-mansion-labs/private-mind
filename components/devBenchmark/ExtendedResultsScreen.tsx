import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { useDevBenchmarkStore } from '../../store/devBenchmarkStore';
import {
  extendedReports,
  type ModelExtendedReport,
  type ReportSection,
} from '../../utils/devBenchmark/extended/report';
import { BenchmarkFrame } from './BenchmarkFrame';
import { Card } from './Card';

export const ExtendedResultsScreen = () => {
  const { styles } = useThemedStyles(createStyles);
  const run = useDevBenchmarkStore((state) => state.run);
  const reports = run ? extendedReports(run) : [];

  const renderLine = (line: string) => (
    <Text
      key={line}
      maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      style={styles.line}
    >
      {line}
    </Text>
  );

  const renderSection = (section: ReportSection) => (
    <React.Fragment key={section.title}>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        style={styles.section}
      >
        {section.title}
      </Text>
      {section.lines.map(renderLine)}
    </React.Fragment>
  );

  const renderModel = (report: ModelExtendedReport) => (
    <Card
      key={report.modelName}
      testID={`dev-benchmark-extended-${report.modelName}`}
      title={`${report.modelName}${report.score === null ? '' : ` · extended score ${Math.round(report.score)}`}`}
    >
      {report.sections.map(renderSection)}
    </Card>
  );

  return (
    <BenchmarkFrame
      title="Extended results"
      back
      testID="dev-benchmark-extended"
    >
      {run?.extendedScore !== undefined && run.extendedScore !== null && (
        <Text
          testID="dev-benchmark-extended-score"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.total}
        >
          Extended score {run.extendedScore}
        </Text>
      )}
      {reports.length === 0 ? (
        <Text style={styles.line}>No extended results yet.</Text>
      ) : (
        reports.map(renderModel)
      )}
    </BenchmarkFrame>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    total: {
      fontFamily: fontFamily.bold,
      fontSize: fontSizes.xl,
      color: theme.text.primary,
    },
    section: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    line: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      color: theme.text.defaultSecondary,
    },
  });
