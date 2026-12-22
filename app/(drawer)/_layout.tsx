import React, { ComponentProps, useCallback, useState } from 'react';
import Drawer, { DrawerContentComponentProps } from 'expo-router/drawer';
import { StyleSheet, useWindowDimensions, View, ViewStyle } from 'react-native';
import { HeaderTitle } from 'expo-router/react-navigation';
import {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useDisplayCornerRadii } from '../../hooks/useDisplayCornerRadii';
import {
  cornerRadiusStyle,
  STRAIGHT_CORNERS,
} from '../../modules/display-corners';
import { isDarkTheme, Theme, withAlpha } from '../../styles/colors';
import CustomDrawer from '../../components/drawer/CustomDrawer';
import DrawerEntrance from '../../components/drawer/DrawerEntrance';
import DrawerProgressBridge from '../../components/drawer/DrawerProgressBridge';
import DrawerScreenShadow from '../../components/drawer/DrawerScreenShadow';
import DrawerScreenEdge from '../../components/drawer/DrawerScreenEdge';
import { useDrawerGeometry } from '../../hooks/useDrawerGeometry';
import { usesNativeHeader } from '../../constants/native-header';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import WebScrapeSheet from '../../components/bottomSheets/WebScrapeSheet';
import { WEB_SEARCH_ENABLED } from '../../constants/web';
import { useTurnInFlight } from '../../hooks/useTurnInFlight';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import LivePane from '../../components/chat-screen/LivePane';
import { OnFoldSide } from '../../components/fold/FoldSide';
import SidebarToggleButton from '../../components/drawer/SidebarToggleButton';
import {
  BesideSidebarInsets,
  SidebarProvider,
  useSidebar,
} from '../../components/drawer/SidebarContext';

const DRAWER_BELOW_SCREEN = -1;
const DRAWER_ABOVE_SCREEN = 3;
const SIDEBAR_BESIDE_SCREEN = 0;
const SIDEBAR_FOLD_SIDE = 'left';

const getRaisedScreenBackground = (theme: Theme) =>
  isDarkTheme(theme)
    ? { backgroundColor: theme.bg.softPrimary }
    : { backgroundColor: withAlpha(theme.bg.strongPrimary, 0.16) };

const renderHeaderTitle = (props: ComponentProps<typeof HeaderTitle>) => (
  <HeaderTitle {...props} maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE} />
);

interface HideableSidebarProps {
  hidden: boolean;
  children: React.ReactNode;
}

const HideableSidebar = ({ hidden, children }: HideableSidebarProps) => (
  <View
    style={sidebarStyles.fill}
    accessibilityElementsHidden={hidden}
    importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
    pointerEvents={hidden ? 'none' : 'auto'}
  >
    {children}
  </View>
);

const renderBesideSidebar = ({ children }: { children: React.ReactNode }) => (
  <BesideSidebarInsets>
    {usesNativeHeader() ? children : <LivePane>{children}</LivePane>}
  </BesideSidebarInsets>
);

const sidebarStyles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

const DrawerLayout = () => (
  <SidebarProvider>
    <DrawerWithSidebar />
  </SidebarProvider>
);

const DrawerWithSidebar = () => {
  const { width } = useWindowDimensions();
  const { styles, theme } = useThemedStyles(createStyles);
  const turnInFlight = useTurnInFlight();
  const [searching, setSearching] = useState(false);
  const [screenDisplaced, setScreenDisplaced] = useState(false);
  const searchExpansion = useSharedValue(0);
  const drawerProgress = useSharedValue(0);
  const cornerRadii = useDisplayCornerRadii(screenDisplaced);
  const { panelWidth: drawerWidth } = useDrawerGeometry();
  const sidebar = useSidebar();
  const raisedScreen = screenDisplaced && !sidebar.available;
  const {
    engaged: sidebarEngaged,
    panelWidth: sidebarPanelWidth,
    edge: sidebarEdge,
  } = sidebar;

  // The drawer library animates `width` on this view too; min and max keep the sidebar's width ours.
  const drawerPanelStyle = useAnimatedStyle(() => {
    if (sidebarEngaged.get()) {
      const panelWidth = sidebarPanelWidth.get();
      return {
        width: panelWidth,
        minWidth: panelWidth,
        maxWidth: panelWidth,
        marginLeft: sidebarEdge.get() - panelWidth,
        zIndex: SIDEBAR_BESIDE_SCREEN,
      };
    }
    return {
      width: Math.round(
        interpolate(searchExpansion.get(), [0, 1], [drawerWidth, width])
      ),
      minWidth: 0,
      maxWidth: width,
      marginLeft: 0,
      zIndex:
        searchExpansion.get() > 0 ? DRAWER_ABOVE_SCREEN : DRAWER_BELOW_SCREEN,
    };
  });

  const renderDrawerContent = useCallback(
    (props: DrawerContentComponentProps) => (
      <>
        <DrawerProgressBridge
          target={drawerProgress}
          onScreenDisplacedChange={setScreenDisplaced}
        />
        <OnFoldSide side={SIDEBAR_FOLD_SIDE}>
          <HideableSidebar hidden={sidebar.available && !sidebar.visible}>
            <DrawerEntrance>
              <CustomDrawer
                {...props}
                searchExpansion={searchExpansion}
                onSearchingChange={setSearching}
              />
            </DrawerEntrance>
          </HideableSidebar>
        </OnFoldSide>
        {sidebar.available ? (
          <View pointerEvents="none" style={styles.edgeBesideChat} />
        ) : (
          <DrawerScreenShadow
            progress={drawerProgress}
            searchExpansion={searchExpansion}
            drawerWidth={drawerWidth}
            cornerRadii={cornerRadii}
          />
        )}
      </>
    ),
    [
      drawerProgress,
      searchExpansion,
      drawerWidth,
      cornerRadii,
      sidebar.available,
      sidebar.visible,
      styles.edgeBesideChat,
    ]
  );

  return (
    <View style={styles.root}>
      {!sidebar.available && (
        <DrawerScreenShadow
          progress={drawerProgress}
          searchExpansion={searchExpansion}
          drawerWidth={drawerWidth}
          cornerRadii={cornerRadii}
        />
      )}
      <Drawer
        drawerContent={renderDrawerContent}
        screenLayout={renderBesideSidebar}
        screenOptions={{
          overlayColor: 'transparent',
          sceneStyle: [
            {
              backgroundColor: theme.bg.softPrimary,
              ...cornerRadiusStyle(
                raisedScreen ? cornerRadii : STRAIGHT_CORNERS
              ),
              borderCurve: 'continuous',
              // Removing borderWidth hides the children on Android RN < 0.88 (facebook/react-native#57789).
              borderWidth: 0,
              overflow: 'hidden',
            },
            raisedScreen && getRaisedScreenBackground(theme),
          ],
          swipeEnabled: !turnInFlight && !searching && !sidebar.available,
          swipeEdgeWidth: width,
          drawerStyle: [
            {
              width: drawerWidth,
              overflow: 'hidden',
              backgroundColor: theme.bg.drawer,
            },
            drawerPanelStyle as ViewStyle,
          ],
          drawerType: sidebar.available ? 'permanent' : 'back',
          headerShadowVisible: false,
          headerShown: true,
          headerStyle: {
            backgroundColor: theme.bg.softPrimary,
          },
          headerTitleAlign: 'center',
          headerTitle: renderHeaderTitle,
          headerTitleStyle: {
            color: theme.text.primary,
            fontFamily: fontFamily.medium,
            fontSize: fontSizes.md,
          },
        }}
      >
        <Drawer.Screen
          name="index"
          options={{
            headerShown: !usesNativeHeader(),
            title: '',
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Drawer.Screen
          name="chat/[id]"
          options={{
            headerShown: !usesNativeHeader(),
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
          }}
        />
      </Drawer>
      {raisedScreen && isDarkTheme(theme) && (
        <DrawerScreenEdge
          progress={drawerProgress}
          searchExpansion={searchExpansion}
          drawerWidth={drawerWidth}
          cornerRadii={cornerRadii}
        />
      )}
      <SidebarToggleButton />
      {WEB_SEARCH_ENABLED && <WebScrapeSheet />}
    </View>
  );
};

export default DrawerLayout;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: theme.bg.drawer,
    },
    edgeBesideChat: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
      width: 1,
      backgroundColor: theme.border.group,
    },
  });
