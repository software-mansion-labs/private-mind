import type { CameraType, FlashMode } from 'expo-camera';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import {
  AppState,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useBackToDismiss } from '../../../hooks/useBackToDismiss';
import { useScreenWidth } from '../../drawer/SidebarContext';
import { Theme } from '../../../styles/colors';
import { Feedback } from '../../../utils/Feedback';
import AttachmentFlight, { type Flight } from './AttachmentFlight';
import AttachmentMenu, {
  attachmentMenuHeight,
  useAttachmentMenuWidth,
  type MenuAction,
  type MenuTools,
} from './AttachmentMenu';
import AttachmentPanel from './AttachmentPanel';
import CameraBar from './CameraBar';
import CameraSheet, { type CameraSheetHandle } from './CameraSheet';
import PhotoGrid, { type PhotoGridHandle } from './PhotoGrid';
import PhotoGridBar from './PhotoGridBar';
import { RetainedOverKeyboardView } from './RetainedOverKeyboardView';
import {
  BOTTOM_BAR,
  COMPOSER,
  DURATION,
  GRID,
  GUTTER,
  PLUS_CENTER_ABOVE_BOTTOM,
  PLUS_CENTER_X,
  panelPalette,
} from './constants';
import type { useAttachmentPanel } from './useAttachmentPanel';
import { usePhotoLibrary, type LibraryPhoto } from './usePhotoLibrary';

interface Props {
  panel: ReturnType<typeof useAttachmentPanel>;
  width: number;
  gridWidth: number;
  gridHeight: number;
  onWindowHeight?: (height: number) => void;
  busyAction?: MenuAction | null;
  menuMaxBottom: number;
  sheetTop: number;
  sheetBottom: number;
  composerBottom: SharedValue<number>;
  rowsBelowStrip: SharedValue<number>;
  strip: SharedValue<number>;
  attach: SharedValue<number>;
  flights: Flight[];
  isFlying: boolean;
  attachAndLeave: (leaving: Flight[]) => void;
  attachPhotos: (photos: LibraryPhoto[]) => void;
  attachCapture: (capture: Promise<string | null>) => void;
  launchFlights: () => void;
  attachedIds: string[];
  maxSelection: number;
  imagesEnabled: boolean;
  attachmentsBlocked?: boolean;
  tools?: MenuTools;
}

const AttachmentOverlay = ({
  panel,
  width,
  gridWidth,
  gridHeight,
  menuMaxBottom,
  onWindowHeight,
  busyAction,
  sheetTop,
  sheetBottom,
  composerBottom,
  rowsBelowStrip,
  strip,
  attach,
  flights,
  isFlying,
  attachAndLeave,
  attachPhotos,
  attachCapture,
  launchFlights,
  attachedIds,
  maxSelection,
  imagesEnabled,
  attachmentsBlocked = false,
  tools = {},
}: Props) => {
  const menuWidth = useAttachmentMenuWidth(gridWidth);
  const { styles } = useThemedStyles(createStyles);
  const { offsetX: paneLeft, trailingOffsetX: paneRight } = useScreenWidth();
  const barTop = sheetBottom - BOTTOM_BAR.inset - BOTTOM_BAR.controlSize;
  const gridRef = useRef<PhotoGridHandle>(null);
  const cameraRef = useRef<CameraSheetHandle>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState<FlashMode>('off');
  const capturing = useRef(false);
  const [holdCamera, setHoldCamera] = useState(false);

  const [photosOpened, setPhotosOpened] = useState(false);
  useEffect(() => {
    if (panel.mode === 'photos') setPhotosOpened(true);
  }, [panel.mode]);
  const [panelOpened, setPanelOpened] = useState(false);
  useEffect(() => {
    if (panel.mode !== 'closed') setPanelOpened(true);
  }, [panel.mode]);
  const { photos, status } = usePhotoLibrary(panelOpened, photosOpened);

  const [enteredSheet, setEnteredSheet] = useState(false);
  useEffect(() => {
    if (panel.mode === 'photos' || panel.mode === 'camera')
      setEnteredSheet(true);
    else if (panel.mode === 'closed') setEnteredSheet(false);
  }, [panel.mode]);

  const { leaveAfterCapture } = panel;
  const leaveWhileCapturing = useCallback(
    (capture: Promise<string | null>) => {
      const pending = {
        closed: false,
        done: false,
        uri: null as string | null,
      };
      const attachCaptured = (uri: string | null) => {
        if (uri) attachPhotos([{ id: uri, uri }]);
      };
      capture.then((uri) => {
        pending.done = true;
        pending.uri = uri;
        capturing.current = false;
        if (pending.closed) setHoldCamera(false);
      });
      leaveAfterCapture(() => {
        pending.closed = true;
        if (pending.done) {
          attachCaptured(pending.uri);
          return;
        }
        setHoldCamera(true);
        attachCapture(capture);
      });
    },
    [attachCapture, attachPhotos, leaveAfterCapture]
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: panel.open.get() }));
  const plusTargetStyle = useAnimatedStyle(() => ({
    top:
      composerBottom.get() - PLUS_CENTER_ABOVE_BOTTOM - COMPOSER.plusWell / 2,
  }));
  const showsSheet = panel.mode === 'photos' || panel.mode === 'camera';
  const openedOnPressIn = useRef(false);

  const togglePhoto = useCallback(
    (photo: LibraryPhoto) => {
      Feedback.toggleOn();
      setSelected((prev) => {
        if (prev.includes(photo.id)) {
          return prev.filter((id) => id !== photo.id);
        }
        return [...prev, photo.id].slice(-maxSelection);
      });
    },
    [maxSelection]
  );

  const confirmSelection = useCallback(() => {
    const picked = selected
      .map((id) => photos.find((photo) => photo.id === id))
      .filter((photo): photo is LibraryPhoto => !!photo)
      .filter((photo) => !attachedIds.includes(photo.id));
    if (!picked.length) return;
    Feedback.attach();

    const gridTop = sheetTop;
    const cellSize = gridWidth / GRID.columns - GRID.gap;
    const fallback = {
      x: GUTTER + (gridWidth - cellSize) / 2,
      y: gridTop + (gridHeight - cellSize) / 2,
      w: cellSize,
      h: cellSize,
    };

    attachAndLeave(
      picked.map((photo, index) => {
        const cell = gridRef.current?.measureCell(photo.id);
        return {
          photo,
          slot: index,
          from: cell
            ? { x: GUTTER + cell.x, y: gridTop + cell.y, w: cell.w, h: cell.h }
            : fallback,
        };
      })
    );
  }, [
    attachAndLeave,
    attachedIds,
    gridHeight,
    gridWidth,
    photos,
    selected,
    sheetTop,
  ]);

  const capturePhoto = useCallback(async () => {
    if (capturing.current) return;
    const camera = cameraRef.current;
    if (!camera) return;
    capturing.current = true;
    if (!CAPTURE_FLIES_INTO_COMPOSER) {
      Feedback.attach();
      leaveWhileCapturing(camera.takePicture());
      return;
    }
    try {
      const uri = await camera.takePicture();
      if (!uri) return;
      const decoded = await Image.loadAsync(uri, {
        maxWidth: PixelRatio.getPixelSizeForLayoutSize(gridWidth),
      }).catch(() => undefined);
      Feedback.attach();
      attachAndLeave([
        {
          photo: { id: uri, uri },
          slot: 0,
          from: { x: GUTTER, y: sheetTop, w: gridWidth, h: gridHeight },
          fromRadius: GRID.panelRadius,
          decoded,
        },
      ]);
    } finally {
      capturing.current = false;
    }
  }, [attachAndLeave, gridHeight, gridWidth, leaveWhileCapturing, sheetTop]);

  const flipCamera = useCallback(() => {
    Feedback.toggleOn();
    setFacing((was) => (was === 'back' ? 'front' : 'back'));
  }, []);

  const toggleFlash = useCallback(() => {
    Feedback.toggleOn();
    setFlash((was) => (was === 'off' ? 'on' : 'off'));
  }, []);

  const clearSelection = useCallback(() => setSelected([]), []);
  const barLeftAt = useRef(0);
  const previousMode = useRef(panel.mode);
  if (previousMode.current !== panel.mode) {
    const was = previousMode.current;
    previousMode.current = panel.mode;
    if (was === 'photos' || was === 'camera') barLeftAt.current = Date.now();
    if (panel.mode !== 'photos' && selected.length) clearSelection();
  }

  const [resumeKey, setResumeKey] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || panel.mode === 'closed') return;
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') setResumeKey((key) => key + 1);
    });
    return () => subscription.remove();
  }, [panel.mode]);

  const dismissFromBackdrop = useCallback(() => {
    if (Date.now() - barLeftAt.current < DURATION.crossfade) return;
    panel.dismiss();
  }, [panel]);

  const overlayMounted = panel.mode !== 'closed' || panel.overlayWarm;
  const [contentMounted, setContentMounted] = useState(overlayMounted);
  if (overlayMounted && !contentMounted) setContentMounted(true);

  useBackToDismiss(overlayMounted, () => {
    if (panel.closing || isFlying) return;
    if (showsSheet) panel.backToMenu();
    else panel.dismiss();
  });

  return (
    <RetainedOverKeyboardView visible={overlayMounted}>
      {contentMounted ? (
        <View
          key={resumeKey}
          pointerEvents={isFlying ? 'none' : 'box-none'}
          style={StyleSheet.absoluteFill}
          onLayout={(event) => {
            const { height } = event.nativeEvent.layout;
            if (height > 0) onWindowHeight?.(height);
          }}
        >
          {overlayMounted && (
            <ShownMarker
              key={panel.openCount}
              onShown={panel.onOverlayLayout}
            />
          )}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}
          />
          <Pressable
            accessibilityLabel="Close attachment menu"
            testID="attachment-backdrop"
            onPress={dismissFromBackdrop}
            disabled={panel.closing}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="box-none"
            style={[styles.overChatPane, { left: paneLeft, right: paneRight }]}
          >
            <AnimatedPressable
              accessible={false}
              testID="attachment-plus-target"
              onPressIn={() => {
                openedOnPressIn.current = panel.openFromPlusTarget();
              }}
              onPress={() => {
                if (!openedOnPressIn.current) panel.onPlusPress();
              }}
              hitSlop={PLUS_TARGET_SLOP}
              style={[styles.plusTarget, plusTargetStyle]}
            />
            <AttachmentPanel
              gridWidth={gridWidth}
              gridHeight={gridHeight}
              menuMaxBottom={menuMaxBottom}
              menuWidth={menuWidth}
              menuHeight={attachmentMenuHeight(tools)}
              sheetTop={sheetTop}
              sheetHeight={gridHeight}
              interactive={
                isFlying || panel.closing
                  ? 'none'
                  : showsSheet
                    ? 'grid'
                    : 'menu'
              }
              glass={!panel.closing}
              open={panel.open}
              morph={panel.morph}
              menuOpacity={panel.menuOpacity}
              gridOpacity={panel.gridOpacity}
              blur={panel.blur}
              composerBottom={composerBottom}
              menu={
                <AttachmentMenu
                  width={menuWidth}
                  onSelect={panel.onMenuAction}
                  imagesEnabled={imagesEnabled}
                  attachmentsBlocked={attachmentsBlocked}
                  busy={busyAction}
                  {...tools}
                />
              }
              grid={
                !enteredSheet && !holdCamera ? null : panel.sheet ===
                  'camera' ? (
                  <CameraSheet
                    ref={cameraRef}
                    width={gridWidth}
                    height={gridHeight}
                    facing={facing}
                    flash={flash}
                    preview={
                      holdCamera ||
                      (panel.mode === 'camera' && !panel.closing && !isFlying)
                    }
                    lifting={isFlying}
                  />
                ) : (
                  <PhotoGrid
                    ref={gridRef}
                    width={gridWidth}
                    height={gridHeight}
                    photos={photos}
                    status={status}
                    selected={selected}
                    lifting={isFlying}
                    onTogglePhoto={togglePhoto}
                  />
                )
              }
            />

            {/* Outside the panel on purpose: glass under the panel's animated
              opacity renders flat. */}
            {panel.sheet === 'camera' ? (
              <CameraBar
                width={gridWidth}
                top={barTop}
                active={panel.mode === 'camera' && !panel.closing && !isFlying}
                fade={panel.gridOpacity}
                flash={flash}
                onBack={panel.backToMenu}
                onCapture={capturePhoto}
                onFlip={flipCamera}
                onToggleFlash={toggleFlash}
              />
            ) : (
              <PhotoGridBar
                width={gridWidth}
                top={barTop}
                selected={selected}
                active={panel.mode === 'photos' && !panel.closing && !isFlying}
                fade={panel.gridOpacity}
                onBack={panel.backToMenu}
                onConfirm={confirmSelection}
              />
            )}

            <AttachmentFlight
              flights={flights}
              screenWidth={width}
              attach={attach}
              strip={strip}
              composerBottom={composerBottom}
              rowsBelowStrip={rowsBelowStrip}
              onShown={launchFlights}
            />
          </View>
        </View>
      ) : null}
    </RetainedOverKeyboardView>
  );
};

const ShownMarker = ({ onShown }: { onShown: () => void }) => (
  <View pointerEvents="none" style={markerStyle} onLayout={onShown} />
);

const markerStyle = { position: 'absolute', width: 1, height: 1 } as const;

const CAPTURE_FLIES_INTO_COMPOSER = Platform.OS === 'ios';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PLUS_TARGET_SLOP = 8;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    backdrop: {
      backgroundColor: panelPalette(theme).backdrop,
    },
    overChatPane: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 0,
    },
    plusTarget: {
      position: 'absolute',
      left: PLUS_CENTER_X - COMPOSER.plusWell / 2,
      width: COMPOSER.plusWell,
      height: COMPOSER.plusWell,
    },
  });

export default AttachmentOverlay;
