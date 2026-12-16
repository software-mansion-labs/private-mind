import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BottomSheetModal, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import SheetDownloadProgress from './SheetDownloadProgress';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { space } from '../../constants/design-system';
import {
  useReadAloudStore,
  type ReadAloudPhase,
} from '../../store/readAloudStore';
import {
  formatReadAloudSize,
  readAloudDownloadBytes,
} from '../../utils/read-aloud/readAloudModelFiles';
import { readAloudLanguageLabel } from '../../utils/read-aloud/readAloudVoices';
import {
  READ_ALOUD_DOWNLOAD_ACTION,
  READ_ALOUD_DOWNLOAD_CANCEL,
  READ_ALOUD_DOWNLOAD_SHEET_TITLE,
  READ_ALOUD_DOWNLOADING_SHEET_BODY,
  readAloudDownloadLanguageCopy,
  readAloudDownloadSheetBody,
} from '../../constants/copy/read-aloud';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';

const isDownloadStepOver = (
  phase: ReadAloudPhase,
  downloadSeen: boolean
): boolean => {
  if (phase === 'downloading') return false;
  if (phase === 'preparing') return downloadSeen;
  return true;
};

export default function ReadAloudDownloadSheet() {
  const { styles } = useThemedStyles(createStyles);
  const sheetRef = useRef<BottomSheetModal>(null);
  const prompt = useReadAloudStore((state) => state.downloadPrompt);
  const closeDownloadPrompt = useReadAloudStore(
    (state) => state.closeDownloadPrompt
  );
  const toggle = useReadAloudStore((state) => state.toggle);
  const phase = useReadAloudStore((state) =>
    prompt && state.messageId === prompt.messageId ? state.phase : 'idle'
  );
  const progress = useReadAloudStore((state) => state.downloadProgress);
  const [started, setStarted] = useState(false);
  const [downloadSeen, setDownloadSeen] = useState(false);

  useEffect(() => {
    if (prompt) sheetRef.current?.present();
  }, [prompt]);

  useEffect(() => {
    if (!started) return;
    if (phase === 'downloading') setDownloadSeen(true);
    if (isDownloadStepOver(phase, downloadSeen)) sheetRef.current?.dismiss();
  }, [started, phase, downloadSeen]);

  const handleDownload = useCallback(() => {
    if (!prompt) return;
    setStarted(true);
    toggle(prompt.messageId, prompt.plan);
  }, [prompt, toggle]);

  const handleCancel = useCallback(() => sheetRef.current?.dismiss(), []);

  const handleDismiss = useCallback(() => {
    setStarted(false);
    setDownloadSeen(false);
    closeDownloadPrompt();
  }, [closeDownloadPrompt]);

  return (
    <BackDismissibleSheetModal
      ref={sheetRef}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={handleDismiss}
    >
      <BottomSheetScrollView
        contentContainerStyle={styles.sheet}
        testID="read-aloud-download-sheet"
      >
        <View style={styles.heading}>
          <Text
            style={styles.title}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            {READ_ALOUD_DOWNLOAD_SHEET_TITLE}
          </Text>
          {prompt && (
            <Text
              style={styles.language}
              testID="read-aloud-download-language"
              maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
            >
              {readAloudDownloadLanguageCopy(
                readAloudLanguageLabel(prompt.plan.language)
              )}
            </Text>
          )}
        </View>
        <Text style={styles.subText}>
          {started
            ? READ_ALOUD_DOWNLOADING_SHEET_BODY
            : readAloudDownloadSheetBody(
                formatReadAloudSize(readAloudDownloadBytes())
              )}
        </Text>
        {started ? (
          <SheetDownloadProgress progress={progress} />
        ) : (
          <>
            <PrimaryButton
              text={READ_ALOUD_DOWNLOAD_ACTION}
              onPress={handleDownload}
            />
            <SecondaryButton
              text={READ_ALOUD_DOWNLOAD_CANCEL}
              onPress={handleCancel}
            />
          </>
        )}
      </BottomSheetScrollView>
    </BackDismissibleSheetModal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingVertical: space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + 16,
      gap: space.six,
      backgroundColor: theme.bg.sheet,
    },
    heading: {
      gap: space.one,
    },
    title: {
      fontSize: fontSizes.lg,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    language: {
      fontSize: fontSizes.md,
      fontFamily: fontFamily.medium,
      color: theme.text.primary,
    },
    subText: {
      fontSize: fontSizes.md,
      fontFamily: fontFamily.regular,
      color: theme.text.defaultSecondary,
    },
  });
