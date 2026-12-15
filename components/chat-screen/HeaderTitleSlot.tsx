import React, { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

interface Props {
  width: number;
  children: ReactNode;
}

const HeaderTitleSlot = ({ width, children }: Props) => (
  <View style={[styles.slot, { width }]}>{children}</View>
);

export default HeaderTitleSlot;

const styles = StyleSheet.create({
  slot: {
    alignItems: 'center',
  },
});
