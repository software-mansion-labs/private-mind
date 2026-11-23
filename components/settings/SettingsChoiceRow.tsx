import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { DIMMED_OPACITY, pressedOpacity } from '../../styles/pressable';
import { radius, space, stroke } from '../../constants/design-system';
import { Feedback } from '../../utils/Feedback';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  label: string;
  options: ChoiceOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  disabled?: boolean;
}

export const SettingsChoiceRow = <T extends string>({
  label,
  options,
  value,
  onValueChange,
  disabled = false,
}: Props<T>) => {
  const { styles } = useThemedStyles(createStyles);

  const handleSelect = (next: T) => {
    if (next === value) return;
    Feedback.toggleOn();
    onValueChange(next);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              onPress={() => handleSelect(option.value)}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              testID={`settings-choice-${option.value}`}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                disabled && styles.optionDisabled,
                pressed && pressedOpacity,
              ]}
            >
              <Text
                style={[styles.optionText, selected && styles.selectedText]}
                numberOfLines={1}
                maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
      gap: space.three,
    },
    label: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    options: {
      flexDirection: 'row',
      gap: space.two,
    },
    option: {
      flex: 1,
      paddingVertical: space.twoHalf,
      borderRadius: radius.full,
      alignItems: 'center',
      borderWidth: stroke.soft,
      borderColor: theme.border.soft,
    },
    optionDisabled: {
      opacity: DIMMED_OPACITY,
    },
    optionSelected: {
      backgroundColor: theme.bg.main,
      borderColor: theme.bg.main,
    },
    optionText: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.primary,
    },
    selectedText: {
      color: theme.text.contrastPrimary,
    },
  });
