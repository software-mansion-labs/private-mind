import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, rowChevron, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import ChevronRight from '../../assets/icons/chevron-right.svg';

interface Props {
  label: string;
  detail?: string;
  testID?: string;
  hint?: string;
  onPress: () => void;
}

export const NavRow = ({ label, detail, testID, hint, onPress }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && pressedOpacity]}
    >
      <Text maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE} style={styles.label}>
        {label}
      </Text>
      <View style={styles.trailing}>
        {detail && (
          <Text
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            style={styles.detail}
          >
            {detail}
          </Text>
        )}
        <ChevronRight
          width={rowChevron.width}
          height={rowChevron.height}
          color={theme.text.defaultTertiary}
        />
      </View>
    </Pressable>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.three,
      minHeight: space.fourteen,
      paddingHorizontal: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    label: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    trailing: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    detail: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
  });
