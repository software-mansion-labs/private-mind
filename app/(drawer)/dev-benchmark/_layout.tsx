import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { DEV_TOOLS } from '../../../constants/dev-tools';

const DevBenchmarkLayout = () =>
  DEV_TOOLS ? (
    <Stack
      screenOptions={{ headerShown: false, animation: 'ios_from_right' }}
    />
  ) : (
    <Redirect href="/" />
  );

export default DevBenchmarkLayout;
