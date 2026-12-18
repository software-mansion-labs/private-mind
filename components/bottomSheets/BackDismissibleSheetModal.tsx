import React, { type Ref, useCallback, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
  type BottomSheetModalProps,
} from '@gorhom/bottom-sheet';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBackToDismiss } from '../../hooks/useBackToDismiss';
import { useHoldModal } from '../../hooks/useHoldModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius, space, stroke } from '../../constants/design-system';
import {
  SHEET_HANDLE_INDICATOR_HEIGHT,
  SHEET_HANDLE_INDICATOR_WIDTH,
  SHEET_HANDLE_PADDING,
  SHEET_RADIUS,
} from '../../constants/bottom-sheet';

const SHEET_TOP_GAP = space.four;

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
  const { height: windowHeight } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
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
      style={[{ marginLeft: left, marginRight: right }, style]}
      maxDynamicContentSize={
        maxDynamicContentSize ?? windowHeight - theme.insets.top - SHEET_TOP_GAP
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
