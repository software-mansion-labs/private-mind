import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import SecondaryButton from '../../SecondaryButton';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { fontFamily, fontSizes, lineHeights } from '../../../styles/fontStyles';
import { space } from '../../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';

interface Props {
  text: string;
  onCancel: () => void;
}

export const CustomVoiceProgress = ({ text, onCancel }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={styles.progress}>
      <Text
        style={styles.progressText}
        accessibilityLiveRegion="polite"
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {text}
      </Text>
      <SecondaryButton text="Cancel" onPress={onCancel} />
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    progress: {
      gap: space.three,
    },
    progressText: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      lineHeight: lineHeights.sm,
      textAlign: 'center',
      color: theme.text.defaultSecondary,
    },
  });
