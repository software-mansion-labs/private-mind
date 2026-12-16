import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { radius, space } from '../../constants/design-system';
import { formatDownloadPercent } from '../../utils/downloadProgress';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  progress: number;
}

export default function SheetDownloadProgress({ progress }: Props) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={styles.progressRow}>
      <View style={styles.progressBarContainer}>
        <View style={[styles.progressBar, { width: `${progress * 100}%` }]} />
      </View>
      <Text
        style={styles.progressText}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {formatDownloadPercent(progress)}
      </Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    progressRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    progressBarContainer: {
      flex: 1,
      height: 8,
      borderRadius: radius.full,
      overflow: 'hidden',
      backgroundColor: theme.bg.softSecondary,
    },
    progressBar: {
      height: '100%',
      borderRadius: radius.full,
      backgroundColor: theme.bg.strongPrimary,
    },
    progressText: {
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
      minWidth: 40,
      textAlign: 'right',
    },
  });
