import React from 'react';
import { View, type ViewProps } from 'react-native';

export const Canvas = (props: ViewProps) => <View {...props} />;

export const installWebGPU = jest.fn();
