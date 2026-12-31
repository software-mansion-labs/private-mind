import React, {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { withTopInsetFloor } from './insets';

const DeviceTopInsetContext = createContext(0);

export const useDeviceTopInset = () => useContext(DeviceTopInsetContext);

interface Props {
  children: ReactNode;
}

const SafeAreaTopFloor = ({ children }: Props) => {
  const insets = useSafeAreaInsets();
  const floored = useMemo(() => withTopInsetFloor(insets), [insets]);
  return (
    <DeviceTopInsetContext.Provider value={insets.top}>
      <SafeAreaInsetsContext.Provider value={floored}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </DeviceTopInsetContext.Provider>
  );
};

export default SafeAreaTopFloor;
