import React, {
  type Ref,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  FadeInDown,
  LinearTransition,
} from 'react-native-reanimated';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from '../bottomSheets/BackDismissibleSheetModal';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { space, textStyles } from '../../constants/design-system';
import { MAX_SHEET_HEIGHT_RATIO } from '../../constants/sources-sheet';
import WebSearchTraceRow from './WebSearchTraceRow';
import { type Row } from './webSearchTrace';
import { STAGGER_MS, WEB_TRACE_TRANSITION_MS } from './webSearchTraceConstants';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';

interface Props {
  ref?: Ref<BottomSheetModal | null>;
  title: string;
  rows: Row[];
  isSearching: boolean;
  onOpen: (url?: string) => void;
  onOpenChallenge: () => void;
}

const WebSearchSheet = ({
  ref,
  title,
  rows,
  isSearching,
  onOpen,
  onOpenChallenge,
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const { height: screenHeight } = useWindowDimensions();

  const seenKeys = useRef<Set<string>>(new Set());
  const enterDelay = useMemo(() => {
    const delays = new Map<string, number>();
    let fresh = 0;
    for (const row of rows) {
      if (seenKeys.current.has(row.key)) {
        delays.set(row.key, 0);
      } else {
        delays.set(row.key, fresh * STAGGER_MS);
        fresh += 1;
      }
    }
    return delays;
  }, [rows]);

  useEffect(() => {
    for (const row of rows) seenKeys.current.add(row.key);
  }, [rows]);

  const forgetSeenRows = useCallback(() => seenKeys.current.clear(), []);

  return (
    <BackDismissibleSheetModal
      ref={ref}
      enableDynamicSizing
      maxDynamicContentSize={screenHeight * MAX_SHEET_HEIGHT_RATIO}
      onDismiss={forgetSeenRows}
    >
      <BottomSheetScrollView
        contentContainerStyle={styles.sheet}
        showsVerticalScrollIndicator={false}
        testID="web-search-sheet"
      >
        <Text
          style={styles.title}
          accessibilityRole="header"
          testID="web-search-sheet-title"
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {title}
        </Text>
        <View>
          {rows.map((row, index) => (
            <Animated.View
              key={row.key}
              layout={
                isSearching
                  ? LinearTransition.duration(WEB_TRACE_TRANSITION_MS)
                  : undefined
              }
              entering={
                isSearching
                  ? FadeInDown.duration(WEB_TRACE_TRANSITION_MS).delay(
                      enterDelay.get(row.key) ?? 0
                    )
                  : undefined
              }
            >
              <WebSearchTraceRow
                row={row}
                isFirst={index === 0}
                isLast={index === rows.length - 1}
                onOpen={onOpen}
                onOpenChallenge={onOpenChallenge}
              />
            </Animated.View>
          ))}
        </View>
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
};

export default WebSearchSheet;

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
