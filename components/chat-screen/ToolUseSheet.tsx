import React, { type Ref } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { ToolUseStat, ToolUseStatus } from '../../database/chatRepository';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { radius, space, textStyles } from '../../constants/design-system';
import { MAX_SHEET_HEIGHT_RATIO } from '../../constants/sources-sheet';
import BackDismissibleSheetModal from '../bottomSheets/BackDismissibleSheetModal';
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
}

const ToolUseSheet = ({ ref, title, uses }: Props) => {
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
            {use.detail ? (
              <Text style={styles.detail} selectable>
                {use.detail}
              </Text>
            ) : null}
          </View>
        ))}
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
    detail: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultSecondary,
      paddingTop: space.three,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border.groupDivider,
    },
  });
