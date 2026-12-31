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
import {
  HeaderHeightContext,
  useNavigationState,
  useRoute,
} from 'expo-router/react-navigation';
import { useSidebar } from '../drawer/SidebarContext';
import { useDrawerGeometry } from '../../hooks/useDrawerGeometry';
import { useVerticalBarSide } from '../../hooks/useVerticalBarSide';
import {
  BAR_SIDE_NOT_YET_KNOWN,
  railBarItems,
  type BarSide,
} from './railBarItems';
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

const useShownInDrawer = () => {
  const route = useRoute();
  return useNavigationState(
    (drawer) => drawer.routes[drawer.index]?.key === route.key
  );
};

const useDrawerAtRest = (): boolean => {
  const drawerProgress = useDrawerProgress();
  const [atRest, setAtRest] = useState(() => drawerProgress.get() === 0);

  useAnimatedReaction(
    () => drawerProgress.get() === 0,
    (rest, wasAtRest) => {
      if (rest !== wasAtRest) runOnJS(setAtRest)(rest);
    }
  );

  return atRest;
};

// UIKit picks rail or bar, and the rail spot, from where the header sits in the window when the screen is shown, so a screen shown mid-slide waits for rest.
const useRestedSinceShown = (atRest: boolean): boolean => {
  const shown = useShownInDrawer();
  const [rested, setRested] = useState(atRest && shown);

  if (!shown && rested) setRested(false);
  if (shown && atRest && !rested) setRested(true);
  return rested;
};

// UIKit re-places bar items whenever the bar changes, and a change while the drawer holds the chat aside moves them to the top bar until the screen is shown again.
const useChangedOnlyAtRest = <T,>(
  latest: T,
  atRest: boolean,
  appliesAnyTime = false
): T => {
  const [applied, setApplied] = useState(latest);
  const settled = atRest || appliesAnyTime ? latest : applied;
  if (settled !== applied) setApplied(settled);
  return settled;
};

const useItemsChangedOnlyAtRest = (latest: BarItems, atRest: boolean) =>
  useChangedOnlyAtRest(latest, atRest, latest === NO_BAR_ITEMS);

const BarSideReport = ({ onChange }: { onChange: (side: BarSide) => void }) => {
  const side = useVerticalBarSide();
  useLayoutEffect(() => onChange(side), [onChange, side]);
  return null;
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
  const {
    railInset,
    railMirrorInset,
    available: sidebarBesideChat,
  } = useSidebar();
  const drawerProgress = useDrawerProgress();
  const { panelWidth: drawerWidth } = useDrawerGeometry();
  const drawerAtRest = useDrawerAtRest();
  const restedSinceShown = useRestedSinceShown(drawerAtRest);
  const [barSide, setBarSide] = useState<
    BarSide | typeof BAR_SIDE_NOT_YET_KNOWN
  >(BAR_SIDE_NOT_YET_KNOWN);
  const {
    shown: itemsShown,
    headerHeldInWindow,
    railInsetHeld,
  } = railBarItems({
    sidebarBesideChat,
    barSide,
    restedSinceShown,
    drawerAtRest,
  });
  const againstTheSlideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: headerHeldInWindow
          ? -drawerProgress.get() * drawerWidth
          : 0,
      },
    ],
  }));
  const withTheSlideStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: headerHeldInWindow ? drawerProgress.get() * drawerWidth : 0,
      },
    ],
  }));
  const overContentStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          (railInset.get() - railMirrorInset.get()) / 2 +
          (headerHeldInWindow ? drawerProgress.get() * drawerWidth : 0),
      },
    ],
  }));
  const latestItems = useMemo(
    () => (itemsShown ? { left: leftItems, right: rightItems } : NO_BAR_ITEMS),
    [itemsShown, leftItems, rightItems]
  );
  const railHeldAside = headerHeldInWindow && !drawerAtRest;
  const items = useItemsChangedOnlyAtRest(latestItems, !railHeldAside);
  const barTint = useChangedOnlyAtRest(tintColor, !railHeldAside);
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
  const setRailHeldAside = useChatHeaderStore(
    (state) => state.setRailHeldAside
  );
  useLayoutEffect(() => {
    if (focused) setRailHeldAside(railHeldAside);
  }, [focused, railHeldAside, setRailHeldAside]);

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
      <Animated.View style={[styles.fill, againstTheSlideStyle]}>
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
              color: barTint,
              headerLeftBarButtonItems: items.left,
              headerRightBarButtonItems: items.right,
              children: (
                <ScreenStackHeaderCenterView>
                  <Animated.View style={overContentStyle}>
                    {title}
                  </Animated.View>
                </ScreenStackHeaderCenterView>
              ),
            }}
          >
            <HeaderHeightContext.Provider value={headerHeight}>
              <HeaderHostContext.Provider value={headerHost}>
                <Animated.View style={[styles.fill, withTheSlideStyle]}>
                  <ScreenSideInsets holdSideInsets={railInsetHeld}>
                    <BarSideReport onChange={setBarSide} />
                    <LivePane>{children}</LivePane>
                  </ScreenSideInsets>
                </Animated.View>
              </HeaderHostContext.Provider>
            </HeaderHeightContext.Provider>
          </ScreenStackItem>
        </ScreenStack>
      </Animated.View>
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
