import React, { RefObject } from 'react';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { StyleSheet, Text } from 'react-native';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import { ContextSizeSelector } from '../settings/ContextSizeSelector';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { CONVERSATION_MEMORY_LABEL } from '../../constants/conversation-memory-copy';
import { space } from '../../constants/design-system';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';

interface Props {
  bottomSheetModalRef: RefObject<BottomSheetModal | null>;
  disabled?: boolean;
}

const ContextSizeSheet = ({ bottomSheetModalRef, disabled = false }: Props) => {
  const { styles } = useThemedStyles(createStyles);

  return (
    <BackDismissibleSheetModal ref={bottomSheetModalRef} enableDynamicSizing>
      <BottomSheetScrollView
        contentContainerStyle={styles.sheet}
        testID="context-size-sheet"
      >
        <Text
          style={styles.title}
          accessibilityRole="header"
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {CONVERSATION_MEMORY_LABEL}
        </Text>
        <ContextSizeSelector
          disabled={disabled}
          label={CONVERSATION_MEMORY_LABEL}
        />
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default ContextSizeSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingVertical: space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
      gap: space.four,
      backgroundColor: theme.bg.sheet,
    },
    title: {
      fontSize: fontSizes.lg,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
  });
