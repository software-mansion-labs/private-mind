import React, {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet } from 'react-native';
import {
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context';
import {
  insetsMoved,
  sideOnlyTheScreenInsets,
  withWiderSideInsets,
} from './insets';

const ScreenBarSideContext = createContext<'left' | 'right' | null>(null);

export const useScreenBarSide = () => useContext(ScreenBarSideContext);

const useInsetsUntilTheyMove = (measured: EdgeInsets) => {
  const [held, setHeld] = useState(measured);
  if (!insetsMoved(held, measured)) return held;
  setHeld(measured);
  return measured;
};

const WithScreenSideInsets = ({
  windowInsets,
  children,
}: {
  windowInsets: EdgeInsets;
  children: ReactNode;
}) => {
  const screenInsets = useSafeAreaInsets();
  const merged = useInsetsUntilTheyMove(
    useMemo(
      () => withWiderSideInsets(windowInsets, screenInsets),
      [windowInsets, screenInsets]
    )
  );
  const barSide = sideOnlyTheScreenInsets(windowInsets, screenInsets);
  return (
    <ScreenBarSideContext.Provider value={barSide}>
      <SafeAreaInsetsContext.Provider value={merged}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </ScreenBarSideContext.Provider>
  );
};

const ScreenSideInsets = ({ children }: { children: ReactNode }) => {
  const windowInsets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const [initialMetrics] = useState(() => ({ insets: windowInsets, frame }));
  return (
    <SafeAreaProvider style={styles.fill} initialMetrics={initialMetrics}>
      <WithScreenSideInsets windowInsets={windowInsets}>
        {children}
      </WithScreenSideInsets>
    </SafeAreaProvider>
  );
};

export default ScreenSideInsets;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
