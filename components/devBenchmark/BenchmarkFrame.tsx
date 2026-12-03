import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { space } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import ArrowLeft from '../../assets/icons/arrow-left.svg';
import DrawerToggleButton from '../drawer/DrawerToggleButton';

interface Props {
  title: string;
  back?: boolean;
  testID?: string;
  headerAction?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const BACK_ICON_SIZE = 20;
const HEADER_HEIGHT = 48;
const HEADER_BUTTON_SIZE = 44;

export const BenchmarkFrame = ({
  title,
  back = false,
  testID,
  headerAction,
  footer,
  children,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles, !!footer);
  const router = useRouter();

  const handleBack = () => router.back();

  return (
    <View testID={testID} style={styles.container}>
      <View style={styles.header}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={space.two}
            onPress={handleBack}
            style={({ pressed }) => [styles.back, pressed && pressedOpacity]}
          >
            <ArrowLeft
              width={BACK_ICON_SIZE}
              height={BACK_ICON_SIZE}
              color={theme.text.primary}
            />
          </Pressable>
        ) : (
          <DrawerToggleButton />
        )}
        <Text
          accessibilityRole="header"
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          numberOfLines={1}
          style={styles.title}
        >
          {title}
        </Text>
        {headerAction}
      </View>
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
      {footer}
    </View>
  );
};

const createStyles = (theme: Theme, hasFooter: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    header: {
      height: HEADER_HEIGHT + theme.insets.top,
      paddingTop: theme.insets.top,
      paddingHorizontal: space.four,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    back: {
      width: HEADER_BUTTON_SIZE,
      height: HEADER_BUTTON_SIZE,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    title: {
      flex: 1,
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.lg,
      color: theme.text.primary,
    },
    content: {
      gap: space.four,
      padding: space.four,
      paddingBottom: hasFooter ? space.four : theme.insets.bottom + space.eight,
    },
  });
