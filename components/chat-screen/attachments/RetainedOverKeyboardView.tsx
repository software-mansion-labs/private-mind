import React, { useMemo, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useWindowDimensions } from 'react-native-keyboard-controller';
import NativeOverKeyboardView from 'react-native-keyboard-controller/src/specs/OverKeyboardViewNativeComponent';
import {
  SideInsetsUsed,
  useWindowSideInsets,
} from '../../safe-area/SideSafeArea';

interface Props {
  visible: boolean;
}

export function RetainedOverKeyboardView({
  visible,
  children,
}: PropsWithChildren<Props>) {
  const { height, width } = useWindowDimensions();
  const { left, right } = useWindowSideInsets();
  const style = useMemo(
    () => [
      styles.absolute,
      Platform.OS === 'ios'
        ? { height, width: width - left - right, left }
        : [styles.stretch, { left, right }],
    ],
    [height, width, left, right]
  );

  return (
    <NativeOverKeyboardView visible={visible}>
      <View collapsable={false} style={style}>
        <SideInsetsUsed>{children}</SideInsetsUsed>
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
