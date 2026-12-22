import React, { useLayoutEffect, useRef, useState } from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { Theme } from '../styles/colors';
import { space, textStyles } from '../constants/design-system';
import { NEW_CHAT_REST_BOTTOM_FRACTION } from '../constants/chat-screen';
import { CAPPED_TEXT_MAX_SCALE } from '../constants/font-scale';
import PrimaryButton from './PrimaryButton';
import TextButton from './TextButton';
import WhatsNewBadge from './WhatsNewBadge';
import { useHeadingAnchor } from './chat-screen/useHeadingAnchor';

const WELCOME_HEADING = 'Welcome!';
import NewChatSwarm, {
  SWARM_CLEARANCE_WITH_DESCRIPTION,
  useNewChatStartedWhileAway,
  useSwarmOncePerNewChat,
} from './chat-screen/NewChatSwarm';

const IMPORT_BUTTON_HEIGHT = 44;
const ACTIONS_GAP = 9;
const CONTENT_GUTTER = space.six;
const DESCRIPTION_GUTTER = space.twelve;

interface Props {
  onChooseModel: () => void;
  onImportChat: () => void;
  playSwarm: boolean;
  arrival: number;
}

const NoModelWelcome = ({
  onChooseModel,
  onImportChat,
  playSwarm,
  arrival,
}: Props) => {
  const { left: leadingInset, right: trailingInset } = useSafeAreaInsets();
  const { styles } = useThemedStyles(createStyles, leadingInset, trailingInset);
  const [screenHeight, setScreenHeight] = useState(0);
  const containerRef = useRef<ViewInstance>(null);
  const heading = useHeadingAnchor(containerRef, screenHeight);
  const swarmStillToPlay = useSwarmOncePerNewChat(playSwarm, arrival);
  const opacityBeforeSwarm = useReducedMotion() ? 1 : 0;
  const headingReveal = useSharedValue(opacityBeforeSwarm);
  const badgeReveal = useSharedValue(opacityBeforeSwarm);
  const swarmQueuedForReturn = useNewChatStartedWhileAway(playSwarm, arrival);
  useLayoutEffect(() => {
    if (!swarmQueuedForReturn) return;
    headingReveal.set(opacityBeforeSwarm);
    badgeReveal.set(opacityBeforeSwarm);
  }, [badgeReveal, headingReveal, opacityBeforeSwarm, swarmQueuedForReturn]);
  const revealStyle = useAnimatedStyle(() => ({
    opacity: headingReveal.get(),
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    opacity: badgeReveal.get(),
  }));
  const restBottom = screenHeight * NEW_CHAT_REST_BOTTOM_FRACTION;

  return (
    <View
      ref={containerRef}
      style={styles.container}
      testID="no-model-welcome"
      onLayout={(event) => setScreenHeight(event.nativeEvent.layout.height)}
    >
      {screenHeight > 0 && (
        <>
          {swarmStillToPlay && (
            <NewChatSwarm
              key={arrival}
              screenHeight={screenHeight}
              headingClearance={SWARM_CLEARANCE_WITH_DESCRIPTION}
              heading={WELCOME_HEADING}
              headingAnchor={heading.anchor}
              headingReveal={headingReveal}
              badgeReveal={badgeReveal}
            />
          )}
          <View
            style={[styles.hero, { bottom: screenHeight - restBottom }]}
            pointerEvents="box-none"
          >
            <Animated.View style={badgeStyle}>
              <WhatsNewBadge />
            </Animated.View>
            <Animated.Text
              ref={heading.textRef}
              style={[styles.heading, revealStyle]}
              accessibilityRole="header"
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
              onTextLayout={heading.onTextLayout}
            >
              {WELCOME_HEADING}
            </Animated.Text>
          </View>
          <Animated.Text
            style={[
              styles.description,
              { top: restBottom + space.two },
              badgeStyle,
            ]}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            Choose a model to get started with Private Mind
          </Animated.Text>
        </>
      )}
      <View style={styles.actions} testID="no-model-welcome-actions">
        <PrimaryButton
          text="Choose a model"
          onPress={onChooseModel}
          style={styles.chooseButton}
          textStyle={styles.chooseButtonText}
        />
        <TextButton
          text="Import chat"
          onPress={onImportChat}
          style={styles.importButton}
          textStyle={styles.importButtonText}
        />
      </View>
    </View>
  );
};

export default NoModelWelcome;

const createStyles = (
  theme: Theme,
  leadingInset: number,
  trailingInset: number
) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    hero: {
      position: 'absolute',
      left: CONTENT_GUTTER + leadingInset,
      right: CONTENT_GUTTER + trailingInset,
      alignItems: 'center',
      gap: space.four,
    },
    heading: {
      ...textStyles.titleH1,
      color: theme.text.primary,
      textAlign: 'center',
    },
    description: {
      position: 'absolute',
      left: DESCRIPTION_GUTTER + leadingInset,
      right: DESCRIPTION_GUTTER + trailingInset,
      ...textStyles.bodySecondaryRegular,
      fontSize: 16,
      lineHeight: 24,
      color: theme.text.defaultSecondary,
      textAlign: 'center',
    },
    actions: {
      position: 'absolute',
      left: space.four + leadingInset,
      right: space.four + trailingInset,
      bottom: theme.insets.bottom + space.four,
      gap: ACTIONS_GAP,
    },
    chooseButton: {
      backgroundColor: theme.bg.chatBar,
    },
    chooseButtonText: {
      color: theme.text.primary,
    },
    importButton: {
      minHeight: IMPORT_BUTTON_HEIGHT,
      borderWidth: 0,
    },
    importButtonText: {
      color: theme.text.onBrand,
    },
  });
