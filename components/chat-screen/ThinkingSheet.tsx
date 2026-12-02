import React, { type Ref } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import {
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetScrollViewMethods,
} from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from '../bottomSheets/BackDismissibleSheetModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useFollowStreamedContent } from '../../hooks/useFollowStreamedContent';
import {
  useLiveThinkingContent,
  type MessageRef,
} from '../../hooks/useLiveThinkingContent';
import { Theme } from '../../styles/colors';
import { space, textStyles } from '../../constants/design-system';
import { MAX_SHEET_HEIGHT_RATIO } from '../../constants/sources-sheet';
import MarkdownComponent from './MarkdownComponent';

interface Props extends MessageRef {
  ref?: Ref<BottomSheetModal | null>;
  title: string;
  inProgress: boolean;
}

const LiveThinkingMarkdown = ({
  id,
  localId,
  inProgress,
}: MessageRef & { inProgress: boolean }) => {
  const content = useLiveThinkingContent({ id, localId });
  return <MarkdownComponent text={content} isThinking streaming={inProgress} />;
};

const ThinkingSheet = ({ ref, id, localId, title, inProgress }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const { height: screenHeight } = useWindowDimensions();
  const {
    scrollRef,
    onContentSizeChange,
    onScrollBeginDrag,
    onScrollEndDrag,
    onMomentumScrollEnd,
    resetFollowing,
  } = useFollowStreamedContent<BottomSheetScrollViewMethods>(inProgress);

  return (
    <BackDismissibleSheetModal
      ref={ref}
      enableDynamicSizing
      maxDynamicContentSize={screenHeight * MAX_SHEET_HEIGHT_RATIO}
      onDismiss={resetFollowing}
    >
      <BottomSheetScrollView
        ref={scrollRef}
        contentContainerStyle={styles.sheet}
        onContentSizeChange={onContentSizeChange}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollEnd={onMomentumScrollEnd}
        showsVerticalScrollIndicator={false}
        testID="thinking-sheet"
      >
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <LiveThinkingMarkdown
          id={id}
          localId={localId}
          inProgress={inProgress}
        />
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
