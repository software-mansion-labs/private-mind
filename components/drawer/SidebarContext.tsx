import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useWindowDimensions } from 'react-native';
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { useReservedRegions } from 'react-native-reserved-regions';
import {
  makeMutable,
  runOnJS,
  runOnUI,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import {
  SIDEBAR_EASING,
  SIDEBAR_LONGEST_STEP_MS,
  SIDEBAR_RAIL_WIDTH,
  SIDEBAR_SLIDE_MS,
  SIDEBAR_TOGGLE_MARGIN,
  SIDEBAR_TOGGLE_SIZE,
  sidebarLayout,
  widthMirroringRail,
} from '../../constants/sidebar';
import { useSidebarStore } from '../../store/sidebarStore';
import { useWindowControlsInset } from '../../hooks/useWindowControlsInset';

export interface Sidebar {
  available: boolean;
  visible: boolean;
  width: number;
  listWidth: number;
  foldInset: number;
  railWidth: number;
  railMirrorWidth: number;
  engaged: SharedValue<boolean>;
  panelWidth: SharedValue<number>;
  liveListWidth: SharedValue<number>;
  edge: SharedValue<number>;
  paneWidth: SharedValue<number>;
  contentWidth: SharedValue<number>;
  paneInset: SharedValue<number>;
  railInset: SharedValue<number>;
  railMirrorInset: SharedValue<number>;
  toggleLeft: SharedValue<number>;
  paneShare: SharedValue<number>;
  onSettled: (listener: () => void) => () => void;
  toggle: () => void;
}

const NO_SIDEBAR: Sidebar = {
  available: false,
  visible: false,
  width: 0,
  listWidth: 0,
  foldInset: 0,
  railWidth: 0,
  railMirrorWidth: 0,
  engaged: makeMutable(false),
  panelWidth: makeMutable(0),
  liveListWidth: makeMutable(0),
  edge: makeMutable(0),
  paneWidth: makeMutable(0),
  contentWidth: makeMutable(0),
  paneInset: makeMutable(0),
  railInset: makeMutable(0),
  railMirrorInset: makeMutable(0),
  toggleLeft: makeMutable(0),
  paneShare: makeMutable(1),
  onSettled: () => () => {},
  toggle: () => {},
};

const SidebarContext = createContext<Sidebar>(NO_SIDEBAR);

export const useSidebar = () => useContext(SidebarContext);

interface SidebarTarget {
  available: boolean;
  shown: boolean;
  width: number;
  foldInset: number;
  leadingInset: number;
  windowControlsInset: number;
  railMirrorWidth: number;
  windowWidth: number;
  onSettled: () => void;
}

const useSidebarMotion = ({
  available,
  shown,
  width,
  foldInset,
  leadingInset,
  windowControlsInset,
  railMirrorWidth,
  windowWidth,
  onSettled,
}: SidebarTarget) => {
  const reveal = shown ? 1 : 0;
  const engaged = useSharedValue(available);
  const liveWindowWidth = useSharedValue(windowWidth);
  const liveLeadingInset = useSharedValue(leadingInset);
  const liveRailMirrorWidth = useSharedValue(railMirrorWidth);
  const liveWindowControlsInset = useSharedValue(windowControlsInset);
  const panelWidth = useSharedValue(width);
  const fold = useSharedValue(foldInset);
  const revealed = useSharedValue(reveal);
  const latestMove = useSharedValue(0);
  const settled = useRef({ available, windowWidth });

  // A layout effect hands the UI thread its values with the commit; a passive effect can run long after the new layout is on screen.
  useLayoutEffect(() => {
    const sameSidebarResized =
      available &&
      settled.current.available &&
      settled.current.windowWidth === windowWidth;
    settled.current = { available, windowWidth };
    runOnUI(() => {
      'worklet';
      const move = latestMove.get() + 1;
      latestMove.set(move);
      engaged.set(available);
      liveWindowWidth.set(windowWidth);
      liveLeadingInset.set(leadingInset);
      liveRailMirrorWidth.set(railMirrorWidth);
      liveWindowControlsInset.set(windowControlsInset);
      if (!sameSidebarResized) {
        panelWidth.set(width);
        fold.set(foldInset);
        revealed.set(reveal);
        runOnJS(onSettled)();
        return;
      }
      const fromWidth = panelWidth.get();
      const fromFold = fold.get();
      const fromReveal = revealed.get();
      let progress = 0;
      let previousFrame: number | null = null;
      // Steps are capped so a frame stalled by mounting the new layout pauses the slide instead of skipping it.
      const slide = (frame: number) => {
        if (latestMove.get() !== move) return;
        const sincePrevious =
          previousFrame === null ? 0 : frame - previousFrame;
        previousFrame = frame;
        progress = Math.min(
          1,
          progress +
            Math.min(sincePrevious, SIDEBAR_LONGEST_STEP_MS) / SIDEBAR_SLIDE_MS
        );
        const eased = SIDEBAR_EASING(progress);
        panelWidth.set(fromWidth + (width - fromWidth) * eased);
        fold.set(fromFold + (foldInset - fromFold) * eased);
        revealed.set(fromReveal + (reveal - fromReveal) * eased);
        if (progress < 1) requestAnimationFrame(slide);
        else runOnJS(onSettled)();
      };
      requestAnimationFrame(slide);
    })();
  }, [
    available,
    engaged,
    fold,
    foldInset,
    latestMove,
    leadingInset,
    liveLeadingInset,
    liveRailMirrorWidth,
    liveWindowControlsInset,
    liveWindowWidth,
    onSettled,
    panelWidth,
    railMirrorWidth,
    reveal,
    revealed,
    width,
    windowControlsInset,
    windowWidth,
  ]);

  const edge = useDerivedValue(() =>
    engaged.get() ? revealed.get() * panelWidth.get() : 0
  );
  const paneWidth = useDerivedValue(() => liveWindowWidth.get() - edge.get());
  const railInset = useDerivedValue(() =>
    engaged.get()
      ? (1 - revealed.get()) * (liveLeadingInset.get() + SIDEBAR_RAIL_WIDTH)
      : 0
  );
  const paneInset = useDerivedValue(() =>
    engaged.get() ? revealed.get() * fold.get() + railInset.get() : 0
  );
  const railMirrorInset = useDerivedValue(() =>
    engaged.get() ? (1 - revealed.get()) * liveRailMirrorWidth.get() : 0
  );
  const contentWidth = useDerivedValue(
    () => paneWidth.get() - paneInset.get() - railMirrorInset.get()
  );
  const paneShare = useDerivedValue(() =>
    liveWindowWidth.get() > 0 ? 1 - edge.get() / liveWindowWidth.get() : 1
  );
  const liveListWidth = useDerivedValue(
    () => panelWidth.get() - liveLeadingInset.get() - fold.get()
  );
  const toggleLeft = useDerivedValue(() =>
    Math.max(
      liveLeadingInset.get() +
        liveWindowControlsInset.get() +
        SIDEBAR_TOGGLE_MARGIN,
      edge.get() - fold.get() - SIDEBAR_TOGGLE_MARGIN - SIDEBAR_TOGGLE_SIZE
    )
  );
  return useMemo(
    () => ({
      engaged,
      panelWidth,
      liveListWidth,
      edge,
      paneWidth,
      contentWidth,
      paneInset,
      railInset,
      railMirrorInset,
      toggleLeft,
      paneShare,
    }),
    [
      engaged,
      panelWidth,
      liveListWidth,
      edge,
      paneWidth,
      contentWidth,
      paneInset,
      railInset,
      railMirrorInset,
      toggleLeft,
      paneShare,
    ]
  );
};

export const SidebarProvider = ({ children }: { children: ReactNode }) => {
  const { width: windowWidth } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const regions = useReservedRegions();
  const hidden = useSidebarStore((state) => state.hidden);
  const toggle = useSidebarStore((state) => state.toggle);
  const windowControlsInset = useWindowControlsInset();
  const layout = useMemo(() => {
    const divisions = regions
      .filter((region) => region.kind === 'division')
      .map((region) => region.frame);
    return sidebarLayout(windowWidth, { left, right }, divisions);
  }, [left, regions, right, windowWidth]);
  const railMirrorWidth = widthMirroringRail(layout, { left, right });

  const settledListeners = useRef(new Set<() => void>());
  const tellSettled = useCallback(() => {
    settledListeners.current.forEach((listener) => listener());
  }, []);
  const onSettled = useCallback((listener: () => void) => {
    settledListeners.current.add(listener);
    return () => {
      settledListeners.current.delete(listener);
    };
  }, []);
  const motion = useSidebarMotion({
    available: layout.available,
    shown: !hidden,
    width: layout.width,
    foldInset: layout.foldInset,
    leadingInset: left,
    windowControlsInset,
    railMirrorWidth,
    windowWidth,
    onSettled: tellSettled,
  });
  const visible = layout.available && !hidden;
  const railWidth = layout.available ? left + SIDEBAR_RAIL_WIDTH : 0;
  const value = useMemo(
    () => ({
      available: layout.available,
      visible,
      width: layout.width,
      listWidth: layout.listWidth,
      foldInset: layout.foldInset,
      railWidth,
      railMirrorWidth,
      ...motion,
      onSettled,
      toggle,
    }),
    [
      layout.available,
      layout.foldInset,
      layout.listWidth,
      layout.width,
      motion,
      onSettled,
      railMirrorWidth,
      railWidth,
      toggle,
      visible,
    ]
  );
  return (
    <SidebarContext.Provider value={value}>{children}</SidebarContext.Provider>
  );
};

export const useScreenWidth = () => {
  const { width } = useWindowDimensions();
  const sidebar = useSidebar();
  const offsetX = sidebar.visible
    ? sidebar.width + sidebar.foldInset
    : sidebar.railWidth;
  const trailingOffsetX = sidebar.visible ? 0 : sidebar.railMirrorWidth;
  return { width: width - offsetX - trailingOffsetX, offsetX, trailingOffsetX };
};

export const useFoldInset = () => {
  const { visible, foldInset } = useSidebar();
  return visible ? foldInset : 0;
};

export const useSettledPaneInset = () => {
  const { visible, foldInset, railWidth } = useSidebar();
  return visible ? foldInset : railWidth;
};

export const BesideSidebarInsets = ({ children }: { children: ReactNode }) => {
  const insets = useSafeAreaInsets();
  const { available } = useSidebar();
  const besideSidebar = useMemo(
    () => (available ? { ...insets, left: 0 } : insets),
    [available, insets]
  );
  return (
    <SafeAreaInsetsContext.Provider value={besideSidebar}>
      {children}
    </SafeAreaInsetsContext.Provider>
  );
};
