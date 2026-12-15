import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { SETTINGS_ROW_HEIGHT } from './SettingsRow';
import { ThemedSwitch } from '../ThemedSwitch';
import { useCappedFontScale } from '../../hooks/useCappedFontScale';

const TOGGLE_LABEL_MAX_LINES = 2;

interface Props {
  label: string;
  description?: string;
  icon?: React.ReactNode;
  value: boolean;
  onValueChange: (value: boolean) => void;
  testID?: string;
}

export const SettingsToggleRow = ({
  label,
  description,
  icon,
  value,
  onValueChange,
  testID,
}: Props) => {
  const labelLineHeight = lineHeights.md * useCappedFontScale();
  const { styles } = useThemedStyles(createStyles, labelLineHeight);

  return (
    <View style={styles.row}>
      {icon && <View style={styles.labelLineSlot}>{icon}</View>}
      <View style={styles.texts}>
        <Text
          numberOfLines={TOGGLE_LABEL_MAX_LINES}
          style={styles.label}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {label}
        </Text>
        {description && (
          <Text
            style={styles.description}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {description}
          </Text>
        )}
      </View>
      <View style={styles.labelLineSlot}>
        <ThemedSwitch
          value={value}
          onValueChange={onValueChange}
          testID={testID}
        />
      </View>
    </View>
  );
};

const createStyles = (theme: Theme, labelLineHeight: number) =>
  StyleSheet.create({
    row: {
      minHeight: SETTINGS_ROW_HEIGHT,
      paddingVertical: space.three,
      paddingHorizontal: space.four,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space.three,
    },
    labelLineSlot: {
      height: labelLineHeight,
      justifyContent: 'center',
    },
    texts: {
      flex: 1,
      gap: space.half,
    },
    label: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    description: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
  });
