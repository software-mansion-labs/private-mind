import React, { memo, useRef } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import StepIcon, { STEP_ICON_SIZE } from './StepIcon';
import LightBulbIcon from '../../assets/icons/light_bulb.svg';
import { Feedback } from '../../utils/Feedback';
import ActivityAnimation from './activity/ActivityAnimation';
import ReplyDetailLine from './ReplyDetailLine';
import ThinkingSheet from './ThinkingSheet';
import type { MessageRef } from '../../hooks/useLiveThinkingContent';

export const THINKING_TITLE = 'Thinking...';
export const THOUGHT_TITLE = 'Thought details';

interface Props extends MessageRef {
  inProgress: boolean;
}

const ThinkingBlock = memo(({ id, localId, inProgress }: Props) => {
  const sheetRef = useRef<BottomSheetModal>(null);
  const title = inProgress ? THINKING_TITLE : THOUGHT_TITLE;

  const openSheet = () => {
    Feedback.sheetOpen();
    Keyboard.dismiss();
    sheetRef.current?.present();
  };

  return (
    <View style={styles.container}>
      <ReplyDetailLine
        icon={
          inProgress ? (
            <ActivityAnimation
              kind="hop"
              size={STEP_ICON_SIZE}
              testID="thinking-indicator"
            />
          ) : (
            <StepIcon icon={LightBulbIcon} iconWidth={8} iconHeight={11} />
          )
        }
        title={title}
        onPress={openSheet}
        accessibilityHint="Shows the model's reasoning"
        testID="thinking-toggle"
      />
      <ThinkingSheet
        ref={sheetRef}
        id={id}
        localId={localId}
        title={title}
        inProgress={inProgress}
      />
    </View>
  );
});

ThinkingBlock.displayName = 'ThinkingBlock';

export default ThinkingBlock;

const styles = StyleSheet.create({
  container: {
    marginTop: 6,
    marginBottom: 6,
  },
});
