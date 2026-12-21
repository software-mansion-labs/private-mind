import React, { type ReactNode } from 'react';
import { StyleSheet, Text, Pressable } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { space } from '../../constants/design-system';
import ChevronRightIcon from '../../assets/icons/chevron-right.svg';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  icon: ReactNode;
  title: string;
  onPress?: () => void;
  accessibilityHint?: string;
  testID?: string;
  titleTestID?: string;
}

const ReplyDetailLine = ({
  icon,
  title,
  onPress,
  accessibilityHint,
  testID,
  titleTestID,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const pressable = onPress !== undefined;

  return (
    <Pressable
      style={styles.line}
      onPress={onPress}
      disabled={!pressable}
      accessibilityRole="button"
      accessibilityHint={pressable ? accessibilityHint : undefined}
      testID={testID}
    >
      {icon}
      <Text
        style={styles.title}
        numberOfLines={1}
        testID={titleTestID}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {title}
      </Text>
      {pressable ? (
        <ChevronRightIcon
          width={space.three}
          height={space.three}
          style={styles.chevron}
        />
      ) : null}
    </Pressable>
  );
};

export default ReplyDetailLine;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    line: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 2,
    },
    title: {
      flexShrink: 1,
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    chevron: {
      color: theme.text.defaultSecondary,
    },
  });
