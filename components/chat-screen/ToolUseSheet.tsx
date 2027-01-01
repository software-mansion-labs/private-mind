import React, { useState, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { ToolUseStat, ToolUseStatus } from '../../database/chatRepository';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius, space, textStyles } from '../../constants/design-system';
import { MAX_SHEET_HEIGHT_RATIO } from '../../constants/sources-sheet';
import BackDismissibleSheetModal from '../bottomSheets/BackDismissibleSheetModal';
import RowChevron from './RowChevron';
import ToolIcon from './ToolIcon';

const STATUS_LABELS: Record<ToolUseStatus, string> = {
  running: 'Running…',
  ok: 'Done',
  error: 'Failed',
  cancelled: 'Cancelled',
};

interface Props {
  ref?: Ref<BottomSheetModal | null>;
  title: string;
  uses: ToolUseStat[];
  answerReasoning?: string;
}

interface SectionProps {
  label: string;
  text: string;
  muted?: boolean;
}

const SheetSection = ({ label, text, muted }: SectionProps) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const [expanded, setExpanded] = useState(false);

  const handleToggle = () => setExpanded((open) => !open);

  return (
    <View style={styles.section}>
      <Pressable
        onPress={handleToggle}
        style={({ pressed }) => [
          styles.sectionHeader,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={label}
        hitSlop={space.two}
        testID="tool-use-section-toggle"
      >
        <Text style={styles.sectionLabel}>{label}</Text>
        <RowChevron expanded={expanded} color={theme.text.defaultTertiary} />
      </Pressable>
      {expanded ? (
        <Text style={muted ? styles.reasoning : styles.detail} selectable>
          {text}
        </Text>
      ) : null}
    </View>
  );
};

const ToolUseSheet = ({ ref, title, uses, answerReasoning }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const { height: screenHeight } = useWindowDimensions();

  return (
    <BackDismissibleSheetModal
      ref={ref}
      enableDynamicSizing
      maxDynamicContentSize={screenHeight * MAX_SHEET_HEIGHT_RATIO}
    >
      <BottomSheetScrollView
        contentContainerStyle={styles.sheet}
        showsVerticalScrollIndicator={false}
        testID="tool-use-sheet"
      >
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        {uses.map((use, index) => (
          <View
            key={`${use.name}-${index}`}
            style={styles.use}
            testID="tool-use-row"
          >
            <View style={styles.header}>
              <ToolIcon toolName={use.name} />
              <View style={styles.heading}>
                <Text style={styles.label} numberOfLines={2}>
                  {use.label}
                </Text>
                {use.argument ? (
                  <Text style={styles.argument} numberOfLines={2}>
                    {use.argument}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.status, styles[use.status]]}>
                {STATUS_LABELS[use.status]}
              </Text>
            </View>
            {use.reasoning ? (
              <SheetSection label="Reasoning" text={use.reasoning} muted />
            ) : null}
            {use.detail ? (
              <SheetSection label="Result" text={use.detail} />
            ) : null}
          </View>
        ))}
        {answerReasoning ? (
          <View style={styles.use} testID="tool-answer-reasoning">
            <SheetSection
              label="Reasoning before the answer"
              text={answerReasoning}
              muted
            />
          </View>
        ) : null}
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default ToolUseSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingHorizontal: space.four,
      paddingTop: space.two,
      paddingBottom: theme.insets.bottom + space.six,
      gap: space.four,
      backgroundColor: theme.bg.sheet,
    },
    title: {
      ...textStyles.titleSheet,
      color: theme.text.primary,
    },
    use: {
      gap: space.three,
      padding: space.four,
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.group,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
    },
    heading: {
      flex: 1,
      gap: space.half,
    },
    label: {
      ...textStyles.bodyPrimaryMedium,
      color: theme.text.primary,
    },
    argument: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
    status: {
      ...textStyles.bodyTertiaryMedium,
      alignSelf: 'flex-start',
      marginTop: space.half,
    },
    running: {
      color: theme.text.accent,
    },
    ok: {
      color: theme.text.success,
    },
    error: {
      color: theme.text.error,
    },
    cancelled: {
      color: theme.text.defaultTertiary,
    },
    section: {
      gap: space.one,
      paddingTop: space.three,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border.groupDivider,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    pressed: {
      opacity: 0.6,
    },
    sectionLabel: {
      ...textStyles.bodyTertiaryMedium,
      color: theme.text.defaultTertiary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    detail: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultSecondary,
    },
    reasoning: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
  });
