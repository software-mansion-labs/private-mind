import React, { useMemo, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useWindowDimensions } from 'react-native-keyboard-controller';
import NativeOverKeyboardView from 'react-native-keyboard-controller/src/specs/OverKeyboardViewNativeComponent';

interface Props {
  visible: boolean;
}

export function RetainedOverKeyboardView({
  visible,
  children,
}: PropsWithChildren<Props>) {
  const { height, width } = useWindowDimensions();
  const style = useMemo(
    () => [
      styles.absolute,
      Platform.OS === 'ios' ? { height, width } : styles.stretch,
    ],
    [height, width]
  );

  return (
    <NativeOverKeyboardView visible={visible}>
      <View collapsable={false} style={style}>
        {children}
      </View>
    </NativeOverKeyboardView>
  );
}

const styles = StyleSheet.create({
  absolute: {
    position: 'absolute',
  },
  stretch: {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
});
