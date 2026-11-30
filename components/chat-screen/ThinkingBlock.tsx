import React, { memo, useEffect, useState } from 'react';
import { View, StyleSheet, Text, Pressable } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import MarkdownComponent from './MarkdownComponent';
import Collapsible from './Collapsible';
import ChevronDown from '../../assets/icons/chevron-down.svg';
import ChevronUp from '../../assets/icons/chevron-up.svg';
import { Feedback } from '../../utils/Feedback';
import { pressedOpacity } from '../../styles/pressable';
import ActivityAnimation from './activity/ActivityAnimation';

const HOP_SIZE = 20;

interface Props {
  content: string;
  isComplete?: boolean;
  inProgress: boolean;
}

const ThinkingBlock = memo(
  ({ content, isComplete = true, inProgress }: Props) => {
    const [expanded, setExpanded] = useState(!isComplete);
    const { styles } = useThemedStyles(createStyles);

    useEffect(() => {
      if (isComplete) setExpanded(false);
    }, [isComplete]);

    const toggleExpanded = () => {
      if (inProgress) return;
      Feedback.sheetOpen();
      setExpanded((prev) => !prev);
    };

    return (
      <View style={styles.thinkingBox}>
        <View style={styles.thinkingHeader}>
          <View style={styles.titleRow}>
            {inProgress ? (
              <ActivityAnimation
                kind="hop"
                size={HOP_SIZE}
                testID="thinking-indicator"
              />
            ) : null}
            <Text style={styles.thinkingTitle}>Thinking...</Text>
          </View>
          <Pressable
            onPress={toggleExpanded}
            style={({ pressed }) => [
              styles.chevronButton,
              pressed && pressedOpacity,
            ]}
            testID="thinking-toggle"
          >
            {inProgress ? null : expanded ? (
              <ChevronUp width={15} height={8} style={styles.chevronIcon} />
            ) : (
              <ChevronDown width={15} height={8} style={styles.chevronIcon} />
            )}
          </Pressable>
        </View>
        <Collapsible expanded={expanded} growsWithContent={inProgress}>
          <MarkdownComponent
            text={content}
            isThinking={true}
            streaming={inProgress}
          />
        </Collapsible>
      </View>
    );
  }
);

export default ThinkingBlock;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    thinkingBox: {
      borderRadius: 12,
      marginTop: 8,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: theme.border.soft,
      padding: 16,
    },
    thinkingHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 6,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    thinkingTitle: {
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    chevronButton: {
      padding: 4,
    },
    chevronIcon: {
      color: theme.text.primary,
    },
  });
