import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useConfirm } from '../../hooks/useConfirm';
import { useSTTStore } from '../../store/sttStore';
import { Feedback } from '../../utils/Feedback';
import {
  STT_MODEL_KINDS,
  type SttModelKind,
  whisperDownloadSizeLabel,
} from '../../utils/sttModelFiles';
import { Theme } from '../../styles/colors';
import { SettingsGroup } from './SettingsGroup';
import { SettingsRow } from './SettingsRow';
import TrashIcon from '../../assets/icons/trash.svg';

const ROW_ICON_SIZE = 20;

const MODEL_NAMES: Record<SttModelKind, string> = {
  english: 'English',
  multilingual: 'multilingual',
};

const removeLabel = (kind: SttModelKind) =>
  `Remove ${MODEL_NAMES[kind]} speech model`;

export const DictationStorageGroup = () => {
  const { styles } = useThemedStyles(createStyles);
  const { confirm, ConfirmElement } = useConfirm();
  const onDisk = useSTTStore((state) => state.onDisk);
  const fetchingKind = useSTTStore((state) => state.fetchingKind);

  useEffect(() => {
    useSTTStore.getState().refreshOnDisk();
  }, []);

  const removableKinds = STT_MODEL_KINDS.filter(
    (kind) => onDisk[kind] && fetchingKind !== kind
  );

  const handleRemove = async (kind: SttModelKind) => {
    const confirmed = await confirm({
      title: `Remove the ${MODEL_NAMES[kind]} speech model?`,
      message: `This frees ${whisperDownloadSizeLabel(kind)}. Dictation downloads it again the next time it needs it.`,
      confirmLabel: 'Remove',
    });
    if (!confirmed) return;
    await useSTTStore.getState().deleteModelFiles(kind);
    Feedback.destructive();
  };

  const renderRow = (kind: SttModelKind) => {
    const handlePress = () => handleRemove(kind);
    return (
      <SettingsRow
        key={kind}
        label={removeLabel(kind)}
        icon={
          <TrashIcon
            width={ROW_ICON_SIZE}
            height={ROW_ICON_SIZE}
            style={styles.rowIcon}
          />
        }
        value={whisperDownloadSizeLabel(kind)}
        onPress={handlePress}
        testID={`dictation-remove-${kind}`}
      />
    );
  };

  if (removableKinds.length === 0) return ConfirmElement;

  return (
    <>
      <SettingsGroup title="Storage">
        {removableKinds.map(renderRow)}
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
