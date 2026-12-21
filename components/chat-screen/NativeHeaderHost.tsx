import React, {
  useCallback,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  StyleSheet,
  View,
  useWindowDimensions,
  type NativeSyntheticEvent,
} from 'react-native';
import { useIsFocused } from 'expo-router';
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
import { useNoticesPush } from '../notices/AppNotices';
import { useDeviceTopInset } from '../safe-area/SafeAreaTopFloor';
import { shiftBelowNotices } from '../safe-area/insets';
import { HeaderHostContext, type BackdropBehindNotices } from './HeaderHost';
import { useChatHeaderStore } from '../../store/chatHeaderStore';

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
  const belowNotices = shiftBelowNotices(useNoticesPush(), useDeviceTopInset());
  const { height: paneHeight } = useWindowDimensions();
  const [backdropBehindNotices, showBehindNotices] =
    useState<BackdropBehindNotices | null>(null);
  const headerHost = useMemo(
    () => ({ shift: belowNotices, showBehindNotices }),
    [belowNotices]
  );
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
  const setChatHeaderBottom = useChatHeaderStore((state) => state.setBottom);
  const focused = useIsFocused();
  useLayoutEffect(() => {
    if (focused && headerHeight > 0) {
      setChatHeaderBottom(belowNotices + headerHeight);
    }
  }, [belowNotices, focused, headerHeight, setChatHeaderBottom]);

  return (
    <View style={[styles.fill, { paddingTop: belowNotices }]}>
      {belowNotices > 0 && backdropBehindNotices && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.behindNotices,
            { height: belowNotices },
            backdropBehindNotices.style,
          ]}
        >
          <View style={{ height: paneHeight }}>
            <LivePane>{backdropBehindNotices.node}</LivePane>
          </View>
        </Animated.View>
      )}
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
            <HeaderHostContext.Provider value={headerHost}>
              <ScreenSideInsets>
                <LivePane>{children}</LivePane>
              </ScreenSideInsets>
            </HeaderHostContext.Provider>
          </HeaderHeightContext.Provider>
        </ScreenStackItem>
      </ScreenStack>
    </View>
  );
};

export default NativeHeaderHost;

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  behindNotices: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
});
