import React, { memo, useCallback, useMemo, useRef } from 'react';
import { Keyboard, StyleSheet } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import { openExternalUrl } from '../../utils/web/openExternalUrl';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import WebIcon from '../../assets/icons/web.svg';
import StepIcon, { STEP_ICON_SIZE } from './StepIcon';
import ActivityAnimation from './activity/ActivityAnimation';
import { type SourceDocument } from '../../database/chatRepository';
import { Feedback } from '../../utils/Feedback';
import {
  useWebSearchStore,
  type WebSearchTraceEntry,
} from '../../store/webSearchStore';
import { buildRows, deriveTitle } from './webSearchTrace';
import { WEB_TRACE_TRANSITION_MS } from './webSearchTraceConstants';
import WebSearchSheet from './WebSearchSheet';
import ReplyDetailLine from './ReplyDetailLine';

interface Props {
  isSearching: boolean;
  trace: WebSearchTraceEntry[];
  results: SourceDocument[];
}

const WebSearchBlock = memo(({ isSearching, trace, results }: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const sheetRef = useRef<BottomSheetModal>(null);

  const challengeActive = useWebSearchStore(
    (state) => isSearching && state.challengeActive
  );
  const openChallenge = useWebSearchStore((state) => state.openChallenge);

  const rows = useMemo(
    () => buildRows(isSearching, trace, results, challengeActive),
    [isSearching, trace, results, challengeActive]
  );

  const openPage = useCallback((url?: string) => {
    if (!url) return;
    openExternalUrl(url);
  }, []);

  const openChallengeFromSheet = useCallback(() => {
    sheetRef.current?.dismiss();
    openChallenge();
  }, [openChallenge]);

  if (rows.length === 0 && !isSearching) return null;

  const title = deriveTitle(isSearching, trace);
  const hasDetails = rows.length > 0;

  const openSheet = () => {
    Feedback.sheetOpen();
    Keyboard.dismiss();
    sheetRef.current?.present();
  };

  return (
    <Animated.View
      style={styles.container}
      layout={
        isSearching
          ? LinearTransition.duration(WEB_TRACE_TRANSITION_MS)
          : undefined
      }
    >
      <ReplyDetailLine
        icon={
          isSearching ? (
            <ActivityAnimation kind="radar" size={STEP_ICON_SIZE} />
          ) : (
            <StepIcon icon={WebIcon} iconWidth={11} iconHeight={11} />
          )
        }
        title={title}
        onPress={hasDetails ? openSheet : undefined}
        accessibilityHint="Shows search details"
        testID="web-search-block"
        titleTestID="web-search-title"
      />
      <WebSearchSheet
        ref={sheetRef}
        title={title}
        rows={rows}
        isSearching={isSearching}
        onOpen={openPage}
        onOpenChallenge={openChallengeFromSheet}
      />
    </Animated.View>
  );
});

WebSearchBlock.displayName = 'WebSearchBlock';

export default WebSearchBlock;

const createStyles = (_theme: Theme) =>
  StyleSheet.create({
    container: {
      marginTop: 6,
      marginBottom: 6,
    },
  });
