import React, { useState } from 'react';
import { TextInput, StyleSheet, View, TextInputProps } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../styles/fontStyles';
import { TEXT_SELECTION, Theme } from '../styles/colors';
import TextInputBorder from './TextInputBorder';
import { CAPPED_TEXT_MAX_SCALE } from '../constants/font-scale';

type TextFieldInputProps = TextInputProps & {
  value: string;
  onChangeText: (text: string) => void;
  icon?: React.ReactNode;
  onFocus?: () => void;
  borderRadius?: number;
};

const TextFieldInput: React.FC<TextFieldInputProps> = ({
  value,
  onChangeText,
  icon,
  onFocus,
  placeholder,
  borderRadius,
  ...props
}) => {
  const { styles, theme } = useThemedStyles(
    createStyles,
    !!icon,
    props.editable !== false
  );
  const [active, setActive] = useState(false);

  return (
    <View style={styles.inputWrapper}>
      <TextInputBorder active={active} borderRadius={borderRadius} />
      {icon}
      <TextInput
        {...TEXT_SELECTION}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.text.defaultTertiary}
        style={styles.input}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        onFocus={() => {
          setActive(true);
          onFocus?.();
        }}
        onBlur={() => setActive(false)}
        {...props}
      />
    </View>
  );
};

export default TextFieldInput;

const createStyles = (
  theme: Theme,
  hasIcon: boolean,
  isEditable: boolean = true
) =>
  StyleSheet.create({
    inputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    input: {
      width: hasIcon ? '90%' : '100%',
      fontSize: fontSizes.md,
      fontFamily: fontFamily.regular,
      color: theme.text.primary,
      opacity: isEditable ? 1 : 0.4,
      lineHeight: 22,
    },
  });
