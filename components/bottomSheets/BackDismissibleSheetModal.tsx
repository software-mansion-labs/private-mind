import React, { type Ref, useCallback, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  type BottomSheetModalProps,
} from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackToDismiss } from '../../hooks/useBackToDismiss';
import { useHoldModal } from '../../hooks/useHoldModal';
import { useFoldDivisions } from '../../hooks/useFoldDivisions';
import { useOwnFoldSide } from '../fold/FoldSide';
import { useModalCardSize } from '../ModalCard';
import type { Frame } from '../../constants/fold';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius, space, stroke } from '../../constants/design-system';
import {
  SHEET_HANDLE_INDICATOR_HEIGHT,
  SHEET_HANDLE_INDICATOR_WIDTH,
  SHEET_HANDLE_PADDING,
  SHEET_RADIUS,
  sheetSideMargins,
} from '../../constants/bottom-sheet';

const SHEET_TOP_GAP = space.four;
const NO_DIVISIONS: readonly Frame[] = [];

const AboveNativeChrome = ({ children }: { children?: React.ReactNode }) => (
  <FullWindowOverlay>
    <GestureHandlerRootView style={overlayStyles.fill}>
      {children}
    </GestureHandlerRootView>
  </FullWindowOverlay>
);

const SHEET_CONTAINER = Platform.OS === 'ios' ? AboveNativeChrome : undefined;

type Props<T> = BottomSheetModalProps<T> & {
  ref?: Ref<BottomSheetModal<T> | null>;
};

const BackDismissibleSheetModal = <T,>({
  ref,
  onAnimate,
  onChange,
  onDismiss,
  backdropComponent,
  handleStyle,
  handleIndicatorStyle,
  backgroundStyle,
  maxDynamicContentSize,
  style,
  ...props
}: Props<T>) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const window = useWindowDimensions();
  const card = useModalCardSize();
  const { width: hostWidth, height: hostHeight } = card ?? window;
  const { left, right } = useSafeAreaInsets();
  const windowDivisions = useFoldDivisions();
  const divisions = card ? NO_DIVISIONS : windowDivisions;
  const side = useOwnFoldSide();
  const besideTheFold = useMemo(
    () => sheetSideMargins(hostWidth, { left, right }, divisions, side),
    [hostWidth, left, right, divisions, side]
  );
  const sheetRef = useRef<BottomSheetModal<T> | null>(null);
  const [open, setOpen] = useState(false);

  useBackToDismiss(open, () => sheetRef.current?.dismiss());
  useHoldModal(open);

  const attachRef = useCallback(
    (sheet: BottomSheetModal<T> | null) => {
      sheetRef.current = sheet;
      if (typeof ref === 'function') ref(sheet);
      else if (ref) ref.current = sheet;
    },
    [ref]
  );

  const renderBackdrop = useCallback(
    (backdropProps: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...backdropProps}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
        style={[backdropProps.style, styles.backdrop]}
      />
    ),
    [styles.backdrop]
  );

  return (
    <BottomSheetModal<T>
      {...props}
      ref={attachRef}
      style={[besideTheFold, style]}
      containerComponent={props.containerComponent ?? SHEET_CONTAINER}
      maxDynamicContentSize={
        maxDynamicContentSize ??
        hostHeight - (card ? 0 : theme.insets.top) - SHEET_TOP_GAP
      }
      backdropComponent={backdropComponent ?? renderBackdrop}
      handleStyle={[styles.handle, handleStyle]}
      handleIndicatorStyle={[styles.handleIndicator, handleIndicatorStyle]}
      backgroundStyle={[styles.background, backgroundStyle]}
      onAnimate={(fromIndex, toIndex, fromPosition, toPosition) => {
        setOpen(toIndex >= 0);
        onAnimate?.(fromIndex, toIndex, fromPosition, toPosition);
      }}
      onChange={(index, position, type) => {
        setOpen(index >= 0);
        onChange?.(index, position, type);
      }}
      onDismiss={() => {
        setOpen(false);
        onDismiss?.();
      }}
    />
  );
};

export default BackDismissibleSheetModal;

const overlayStyles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    backdrop: {
      backgroundColor: theme.bg.overlay,
    },
    handle: {
      paddingVertical: SHEET_HANDLE_PADDING,
      borderTopLeftRadius: SHEET_RADIUS,
      borderTopRightRadius: SHEET_RADIUS,
      // Transparent so the background's top border shows through the handle.
      backgroundColor: 'transparent',
    },
    handleIndicator: {
      width: SHEET_HANDLE_INDICATOR_WIDTH,
      height: SHEET_HANDLE_INDICATOR_HEIGHT,
      borderRadius: radius.full,
      backgroundColor: theme.border.soft,
    },
    background: {
      borderRadius: SHEET_RADIUS,
      backgroundColor: theme.bg.sheet,
      borderWidth: stroke.soft,
      borderColor: theme.border.sheet,
      boxShadow: theme.shadow.sheet,
    },
  });
