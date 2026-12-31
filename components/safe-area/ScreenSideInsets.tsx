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
  sideInsetsStillReturning,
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

const useInsetsHeldThroughGap = (measured: EdgeInsets, holding: boolean) => {
  const [held, setHeld] = useState<EdgeInsets | null>(null);
  if (holding && held === null) {
    setHeld(measured);
    return measured;
  }
  if (held && !holding && !sideInsetsStillReturning(held, measured)) {
    setHeld(null);
    return measured;
  }
  return held ?? measured;
};

const WithScreenSideInsets = ({
  windowInsets,
  holdSideInsets,
  children,
}: {
  windowInsets: EdgeInsets;
  holdSideInsets: boolean;
  children: ReactNode;
}) => {
  const screenInsets = useInsetsHeldThroughGap(
    useSafeAreaInsets(),
    holdSideInsets
  );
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

const ScreenSideInsets = ({
  holdSideInsets = false,
  children,
}: {
  holdSideInsets?: boolean;
  children: ReactNode;
}) => {
  const windowInsets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const [initialMetrics] = useState(() => ({ insets: windowInsets, frame }));
  return (
    <SafeAreaProvider style={styles.fill} initialMetrics={initialMetrics}>
      <WithScreenSideInsets
        windowInsets={windowInsets}
        holdSideInsets={holdSideInsets}
      >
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
