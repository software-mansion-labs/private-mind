import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { lineHeights } from '../../styles/fontStyles';
import { space, textStyles } from '../../constants/design-system';
import { formatTimeLeft, secondsLeft } from '../../utils/downloadEta';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  modelSize?: number;
  progress: number;
  rate?: number;
  verifying?: boolean;
}

export const VERIFYING_DOWNLOAD_LABEL = 'Verifying…';

const DownloadProgressDetails = ({
  modelSize,
  progress,
  rate,
  verifying = false,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const remaining = verifying ? undefined : secondsLeft(progress, rate);

  return (
    <View style={styles.detailsRow}>
      {modelSize ? (
        <Text
          style={styles.bytes}
          numberOfLines={1}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {(modelSize * progress).toFixed(2)} of {modelSize.toFixed(2)} GB
        </Text>
      ) : null}
      {verifying && (
        <Text
          style={styles.timeLeft}
          testID="downloading-model-verifying"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {VERIFYING_DOWNLOAD_LABEL}
        </Text>
      )}
      {remaining !== undefined && (
        <Text
          style={styles.timeLeft}
          testID="downloading-model-time-left"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {formatTimeLeft(remaining)}
        </Text>
      )}
    </View>
  );
};

export default DownloadProgressDetails;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    detailsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      columnGap: space.two,
      minHeight: lineHeights.xs,
    },
    bytes: {
      flexShrink: 1,
      ...textStyles.bodyTertiaryRegular,
      fontVariant: ['tabular-nums'],
      color: theme.text.defaultTertiary,
    },
    timeLeft: {
      flexShrink: 1,
      ...textStyles.bodyTertiaryMedium,
      fontVariant: ['tabular-nums'],
      color: theme.text.defaultSecondary,
    },
  });
