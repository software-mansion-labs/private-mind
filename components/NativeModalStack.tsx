import React from 'react';
import { StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { NativeHeaderScope } from './GlassScreenHeader';
import SideSafeArea from './safe-area/SideSafeArea';
import { usesNativeHeader } from '../constants/native-header';
import { useNativeModalHeaderOptions } from '../hooks/useNativeModalHeaderOptions';

const renderInsetScreen = ({ children }: { children: React.ReactElement }) => (
  <SideSafeArea style={styles.fill}>{children}</SideSafeArea>
);

const NativeModalStack = () => {
  const headerOptions = useNativeModalHeaderOptions();

  return (
    <NativeHeaderScope>
      <Stack
        screenLayout={usesNativeHeader() ? renderInsetScreen : undefined}
        screenOptions={{ ...headerOptions, animation: 'ios_from_right' }}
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
