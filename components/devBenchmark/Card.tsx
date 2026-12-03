import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { radius, space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  title?: string;
  testID?: string;
  children: React.ReactNode;
}

export const Card = ({ title, testID, children }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View testID={testID} style={styles.card}>
      {title && (
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          style={styles.title}
        >
          {title}
        </Text>
      )}
      {children}
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.three,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    title: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
  });
