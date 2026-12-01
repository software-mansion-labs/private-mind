import React, { type Ref, useCallback, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import {
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetScrollViewMethods,
} from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from '../bottomSheets/BackDismissibleSheetModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { space, textStyles } from '../../constants/design-system';
import { MAX_SHEET_HEIGHT_RATIO } from '../../constants/sources-sheet';
import MarkdownComponent from './MarkdownComponent';

interface Props {
  ref?: Ref<BottomSheetModal | null>;
  title: string;
  content: string;
  inProgress: boolean;
}

const ThinkingSheet = ({ ref, title, content, inProgress }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const { height: screenHeight } = useWindowDimensions();
  const scrollRef = useRef<BottomSheetScrollViewMethods>(null);

  const followStreamedText = useCallback(() => {
    if (inProgress) scrollRef.current?.scrollToEnd({ animated: true });
  }, [inProgress]);

  return (
    <BackDismissibleSheetModal
      ref={ref}
      enableDynamicSizing
      maxDynamicContentSize={screenHeight * MAX_SHEET_HEIGHT_RATIO}
    >
      <BottomSheetScrollView
        ref={scrollRef}
        contentContainerStyle={styles.sheet}
        onContentSizeChange={followStreamedText}
        showsVerticalScrollIndicator={false}
        testID="thinking-sheet"
      >
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <MarkdownComponent text={content} isThinking streaming={inProgress} />
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default ThinkingSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingHorizontal: space.four,
      paddingTop: space.two,
      paddingBottom: theme.insets.bottom + space.six,
      gap: space.three,
      backgroundColor: theme.bg.sheet,
    },
    title: {
      ...textStyles.titleH3,
      color: theme.text.primary,
    },
  });
