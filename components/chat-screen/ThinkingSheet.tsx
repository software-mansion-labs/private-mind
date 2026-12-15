import React, { type Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';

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

const SNAP_POINTS = [`${MAX_SHEET_HEIGHT_RATIO * 100}%`];

const ThinkingSheet = ({ ref, id, localId, title, inProgress }: Props) => {
  const { styles } = useThemedStyles(createStyles);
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
      snapPoints={SNAP_POINTS}
      enableDynamicSizing={false}
      onDismiss={resetFollowing}
    >
      <View style={styles.header}>
        <Text
          style={styles.title}
          accessibilityRole="header"
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {title}
        </Text>
      </View>
      <BottomSheetScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        onContentSizeChange={onContentSizeChange}
        onScrollBeginDrag={onScrollBeginDrag}
        onScrollEndDrag={onScrollEndDrag}
        onMomentumScrollEnd={onMomentumScrollEnd}
        showsVerticalScrollIndicator={false}
        testID="thinking-sheet"
      >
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
    header: {
      paddingHorizontal: space.four,
      paddingTop: space.two,
      paddingBottom: space.three,
    },
    content: {
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.six,
    },
    title: {
      ...textStyles.titleH3,
      color: theme.text.primary,
    },
  });
