import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Toast from 'react-native-toast-message';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useConfirm } from '../../hooks/useConfirm';
import { useSTTStore } from '../../store/sttStore';
import { Feedback } from '../../utils/Feedback';
import {
  STT_MODEL_KINDS,
  whisperDownloadSizeBytes,
} from '../../utils/sttModelFiles';
import { Theme } from '../../styles/colors';
import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';
import TrashIcon from '../../assets/icons/trash.svg';

const ROW_ICON_SIZE = 20;
const BYTES_PER_MB = 1_000_000;

const formatSize = (bytes: number) => `${Math.round(bytes / BYTES_PER_MB)} MB`;

export const DictationStorageGroup = () => {
  const { styles } = useThemedStyles(createStyles);
  const { confirm, ConfirmElement } = useConfirm();
  const onDisk = useSTTStore((state) => state.onDisk);
  const fetchingKind = useSTTStore((state) => state.fetchingKind);

  useEffect(() => {
    useSTTStore.getState().refreshOnDisk();
  }, []);

  const downloadedKinds = STT_MODEL_KINDS.filter((kind) => onDisk[kind]);
  const downloadedBytes = downloadedKinds.reduce(
    (total, kind) => total + whisperDownloadSizeBytes(kind),
    0
  );
  const nothingToRemove = downloadedKinds.length === 0;

  const handleRemove = async () => {
    const confirmed = await confirm({
      title: 'Remove the speech model?',
      message: 'Dictation downloads it again when needed.',
      confirmLabel: 'Remove',
    });
    if (!confirmed) return;
    const stt = useSTTStore.getState();
    for (const kind of downloadedKinds) await stt.deleteModelFiles(kind);
    Feedback.destructive();
    Toast.show({ type: 'defaultToast', text1: 'Speech model removed' });
  };

  return (
    <>
      <SettingsGroup title="Storage">
        <SettingsRow
          label="Remove speech model"
          icon={
            <TrashIcon
              width={ROW_ICON_SIZE}
              height={ROW_ICON_SIZE}
              style={styles.rowIcon}
            />
          }
          value={
            nothingToRemove ? 'Not downloaded' : formatSize(downloadedBytes)
          }
          disabled={nothingToRemove || fetchingKind !== null}
          onPress={handleRemove}
          testID="dictation-remove-speech-model"
        />
      </SettingsGroup>
      {ConfirmElement}
    </>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    rowIcon: {
      color: theme.text.primary,
    },
  });
