import React, { useCallback, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, type NativeSyntheticEvent } from 'react-native';
import { useDrawerProgress } from 'expo-router/drawer';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
} from 'react-native-reanimated';
import {
  ScreenStack,
  ScreenStackHeaderCenterView,
  ScreenStackItem,
  type HeaderBarButtonItem,
} from 'react-native-screens';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { useSidebar } from '../drawer/SidebarContext';
import ScreenSideInsets from '../safe-area/ScreenSideInsets';
import LivePane from './LivePane';

const NO_EDGE_EFFECTS = {
  top: 'hidden',
  bottom: 'hidden',
  left: 'hidden',
  right: 'hidden',
} as const;

interface BarItems {
  left: HeaderBarButtonItem[];
  right: HeaderBarButtonItem[];
}

const NO_BAR_ITEMS: BarItems = { left: [], right: [] };

// UIKit places rail items from where the header sits in the window on every layout pass, so a pass while the drawer has slid the chat aside strands them mid-screen.
const useItemsOnlyAtRest = (latest: BarItems): BarItems => {
  const drawerProgress = useDrawerProgress();
  const sidebar = useSidebar();
  const [atRest, setAtRest] = useState(() => drawerProgress.get() === 0);

  useAnimatedReaction(
    () => drawerProgress.get() === 0,
    (rest, wasAtRest) => {
      if (rest !== wasAtRest) runOnJS(setAtRest)(rest);
    }
  );

  return atRest || sidebar.available ? latest : NO_BAR_ITEMS;
};

interface Props {
  title: ReactNode;
  leftItems: HeaderBarButtonItem[];
  rightItems: HeaderBarButtonItem[];
  tintColor?: string;
  children: ReactNode;
}

const NativeHeaderHost = ({
  title,
  leftItems,
  rightItems,
  tintColor,
  children,
}: Props) => {
  const [headerHeight, setHeaderHeight] = useState(0);
  const { railInset } = useSidebar();
  const overContentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: railInset.get() / 2 }],
  }));
  const latestItems = useMemo(
    () => ({ left: leftItems, right: rightItems }),
    [leftItems, rightItems]
  );
  const items = useItemsOnlyAtRest(latestItems);
  const handleHeaderHeightChange = useCallback(
    (event: NativeSyntheticEvent<{ headerHeight: number }>) =>
      setHeaderHeight(event.nativeEvent.headerHeight),
    []
  );

  return (
    <ScreenStack style={styles.fill}>
      <ScreenStackItem
        screenId="native-header-host"
        activityState={2}
        style={styles.fill}
        onHeaderHeightChange={handleHeaderHeightChange}
        scrollEdgeEffects={NO_EDGE_EFFECTS}
        headerConfig={{
          translucent: true,
          backgroundColor: 'transparent',
          hideShadow: true,
          minimizationBehavior: 'never',
          hideBackButton: true,
          title: '',
          color: tintColor,
          headerLeftBarButtonItems: items.left,
          headerRightBarButtonItems: items.right,
          children: (
            <ScreenStackHeaderCenterView>
              <Animated.View style={overContentStyle}>{title}</Animated.View>
            </ScreenStackHeaderCenterView>
          ),
        }}
      >
        <HeaderHeightContext.Provider value={headerHeight}>
          <ScreenSideInsets>
            <LivePane>{children}</LivePane>
          </ScreenSideInsets>
        </HeaderHeightContext.Provider>
      </ScreenStackItem>
    </ScreenStack>
  );
};

export default NativeHeaderHost;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
