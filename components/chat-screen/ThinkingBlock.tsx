import React, { memo, useEffect, useState } from 'react';
import { View, StyleSheet, Text, Pressable } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import MarkdownComponent from './MarkdownComponent';
import Collapsible from './Collapsible';
import RowChevron from './RowChevron';
import StepIcon from './StepIcon';
import LightBulbIcon from '../../assets/icons/light_bulb.svg';
import { Feedback } from '../../utils/Feedback';
import ActivityAnimation from './activity/ActivityAnimation';

const ICON_SLOT = 20;
const TITLE_GAP = 8;
const CARD_PADDING_V = 10;
const CARD_PADDING_H = 12;

interface Props {
  content: string;
  isComplete?: boolean;
  inProgress: boolean;
}

const ThinkingBlock = memo(
  ({ content, isComplete = true, inProgress }: Props) => {
    const [expanded, setExpanded] = useState(!isComplete);
    const { styles, theme } = useThemedStyles(createStyles);

    useEffect(() => {
      if (isComplete) setExpanded(false);
    }, [isComplete]);

    const toggleExpanded = () => {
      if (inProgress) return;
      Feedback.sheetOpen();
      setExpanded((prev) => !prev);
    };

    return (
      <View style={styles.card}>
        <Pressable
          onPress={toggleExpanded}
          style={styles.header}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          testID="thinking-toggle"
        >
          <View style={styles.iconSlot}>
            {inProgress ? (
              <ActivityAnimation
                kind="hop"
                size={ICON_SLOT}
                testID="thinking-indicator"
              />
            ) : (
              <StepIcon icon={LightBulbIcon} iconWidth={8} iconHeight={11} />
            )}
          </View>
          <Text style={styles.title}>Thinking...</Text>
          {inProgress ? null : (
            <RowChevron
              expanded={expanded}
              color={theme.text.defaultSecondary}
            />
          )}
        </Pressable>
        <Collapsible expanded={expanded} growsWithContent={inProgress}>
          <View style={styles.body}>
            <MarkdownComponent
              text={content}
              isThinking={true}
              streaming={inProgress}
            />
          </View>
        </Collapsible>
      </View>
    );
  }
);

export default ThinkingBlock;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      marginTop: 8,
      marginBottom: 8,
      borderRadius: 12,
      backgroundColor: theme.bg.softTertiary,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: TITLE_GAP,
      paddingVertical: CARD_PADDING_V,
      paddingHorizontal: CARD_PADDING_H,
    },
    iconSlot: {
      width: ICON_SLOT,
      height: ICON_SLOT,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      flex: 1,
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    body: {
      paddingLeft: CARD_PADDING_H + ICON_SLOT + TITLE_GAP,
      paddingRight: CARD_PADDING_H,
      paddingBottom: CARD_PADDING_V,
    },
  });
