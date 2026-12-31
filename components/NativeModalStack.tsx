import React from 'react';
import { StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { NativeHeaderScope } from './GlassScreenHeader';
import SideSafeArea from './safe-area/SideSafeArea';
import { usesNativeHeader } from '../constants/native-header';
import { useNativeModalHeaderOptions } from '../hooks/useNativeModalHeaderOptions';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { Theme } from '../styles/colors';

const renderInsetScreen = ({ children }: { children: React.ReactElement }) => (
  <SideSafeArea style={styles.fill}>{children}</SideSafeArea>
);

const NativeModalStack = () => {
  const headerOptions = useNativeModalHeaderOptions();
  const { styles: themedStyles } = useThemedStyles(createStyles);

  return (
    <NativeHeaderScope>
      <Stack
        screenLayout={usesNativeHeader() ? renderInsetScreen : undefined}
        screenOptions={{
          ...headerOptions,
          animation: 'ios_from_right',
          contentStyle: themedStyles.screen,
        }}
      />
    </NativeHeaderScope>
  );
};

export default NativeModalStack;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      backgroundColor: theme.bg.softPrimary,
    },
  });
