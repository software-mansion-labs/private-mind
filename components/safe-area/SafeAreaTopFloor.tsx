import React, { useMemo, type ReactNode } from 'react';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { withTopInsetFloor } from './insets';

interface Props {
  children: ReactNode;
}

const SafeAreaTopFloor = ({ children }: Props) => {
  const insets = useSafeAreaInsets();
  const floored = useMemo(() => withTopInsetFloor(insets), [insets]);
  return (
    <SafeAreaInsetsContext.Provider value={floored}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
};

export default SafeAreaTopFloor;
