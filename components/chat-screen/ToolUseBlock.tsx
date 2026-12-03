import React, { memo, useMemo, useRef } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import PuzzleIcon from '../../assets/icons/puzzle.svg';
import type { ToolUseStat } from '../../database/chatRepository';
import { Feedback } from '../../utils/Feedback';
import ActivityAnimation from './activity/ActivityAnimation';
import ReplyDetailLine from './ReplyDetailLine';
import StepIcon, { STEP_ICON_SIZE } from './StepIcon';
import WebSearchSheet from './WebSearchSheet';
import { toolUseRows, toolUseTitle } from './toolUseTrace';

interface Props {
  uses?: ToolUseStat[];
}

const ignoreLink = () => {};

const ToolUseBlock = memo(({ uses }: Props) => {
  const sheetRef = useRef<BottomSheetModal>(null);
  const rows = useMemo(() => toolUseRows(uses ?? []), [uses]);

  if (!uses?.length) return null;

  const running = uses.some((use) => use.status === 'running');
  const title = toolUseTitle(uses);

  const openSheet = () => {
    Feedback.sheetOpen();
    Keyboard.dismiss();
    sheetRef.current?.present();
  };

  return (
    <View style={styles.container}>
      <ReplyDetailLine
        icon={
          running ? (
            <ActivityAnimation kind="build" size={STEP_ICON_SIZE} />
          ) : (
            <StepIcon icon={PuzzleIcon} iconWidth={11} iconHeight={11} />
          )
        }
        title={title}
        onPress={openSheet}
        accessibilityHint="Shows which tools the answer used"
        testID="tool-use-block"
        titleTestID="tool-use-title"
      />
      <WebSearchSheet
        ref={sheetRef}
        title={title}
        rows={rows}
        isSearching={running}
        onOpen={ignoreLink}
        onOpenChallenge={ignoreLink}
      />
    </View>
  );
});

ToolUseBlock.displayName = 'ToolUseBlock';

export default ToolUseBlock;

const styles = StyleSheet.create({
  container: {
    marginTop: 6,
    marginBottom: 6,
  },
});
