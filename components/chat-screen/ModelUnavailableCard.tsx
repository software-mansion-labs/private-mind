import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Model } from '../../database/modelRepository';
import { radius, space, textStyles } from '../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { getModelFamily } from '../../utils/modelFamily';
import ModelFamilyTile from '../model-hub/ModelFamilyTile';
import { composerControlSurface } from './composerControl';
import { Glass } from '../Glass';
import { COMPOSER, COMPOSER_CARD_RADIUS } from './attachments/constants';
import { BADGE_HEIGHT, LOADER_SCALE } from './ComposerModelBadge';
import ChooseModelPill from './ChooseModelPill';
import { useModelDownload } from '../../hooks/useModelDownload';
import { ModelState } from '../../store/modelStore';
import { VERIFYING_DOWNLOAD_LABEL } from '../model-hub/DownloadProgressDetails';

export const DOWNLOAD_AGAIN_LABEL = 'Download again';

const downloadingLabel = (progress: number) =>
  `Downloading ${Math.round(progress * 100)}%`;

const canDownloadAgain = (model?: Model): model is Model =>
  !!model && model.source !== 'local';

const unavailableMessage = (model?: Model) =>
  `${model?.modelName ?? "This chat's model"} isn't on this device anymore`;

const verifyingMessage = (model?: Model) =>
  `${model?.modelName ?? "This chat's model"} is being checked before it can answer`;

interface Props {
  model?: Model;
  pendingModel?: Model;
  verifying?: boolean;
  onPress: () => void;
}

interface DownloadAgainPillProps {
  model: Model;
}

const DownloadAgainPill = ({ model }: DownloadAgainPillProps) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const { status, progress, verifying, startDownload } =
    useModelDownload(model);
  const downloading = status === ModelState.Downloading;

  const label = () => {
    if (verifying) return VERIFYING_DOWNLOAD_LABEL;
    if (downloading) return downloadingLabel(progress);
    return DOWNLOAD_AGAIN_LABEL;
  };

  const handleDownloadAgain = () => {
    startDownload();
  };

  return (
    <Pressable
      style={({ pressed }) => [styles.downloadPill, pressed && pressedOpacity]}
      onPress={handleDownloadAgain}
      disabled={downloading}
      accessibilityRole="button"
      accessibilityState={{ disabled: downloading, busy: downloading }}
      accessibilityLabel={`${label()}: ${model.modelName}`}
      testID="model-unavailable-download-again"
    >
      <Text
        style={styles.pillLabel}
        numberOfLines={1}
        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
      >
        {label()}
      </Text>
      {downloading && (
        <ActivityIndicator
          size="small"
          color={theme.text.onChatBar}
          style={styles.loader}
        />
      )}
    </Pressable>
  );
};

const ModelUnavailableCard = ({
  model,
  pendingModel,
  verifying = false,
  onPress,
}: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const message = verifying
    ? verifyingMessage(model)
    : unavailableMessage(model);

  return (
    <Glass radius={COMPOSER_CARD_RADIUS} fallbackTint={theme.bg.chatBar}>
      <Pressable
        style={({ pressed }) => [styles.card, pressed && pressedOpacity]}
        onPress={onPress}
        disabled={!!pendingModel}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!pendingModel, busy: !!pendingModel }}
        accessibilityLabel={
          pendingModel
            ? `${message}. Loading ${pendingModel.modelName}`
            : `${message}. Choose a model`
        }
        testID="model-unavailable-card"
      >
        <Text style={styles.message}>{message}</Text>
        {pendingModel ? (
          <View style={styles.pill}>
            <ModelFamilyTile
              family={getModelFamily(pendingModel)}
              size="badge"
              iconColor={theme.text.onChatBar}
            />
            <Text
              style={styles.pillLabel}
              numberOfLines={1}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {pendingModel.modelName}
            </Text>
            <ActivityIndicator
              size="small"
              color={theme.text.onChatBar}
              style={styles.loader}
              testID="model-unavailable-card-loader"
            />
          </View>
        ) : (
          <View style={styles.actions}>
            <ChooseModelPill />
            {canDownloadAgain(model) && <DownloadAgainPill model={model} />}
          </View>
        )}
      </Pressable>
    </Glass>
  );
};

export default ModelUnavailableCard;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: space.three,
      padding: COMPOSER.cardPadding,
    },
    message: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.onChatBarMuted,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.two,
    },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexShrink: 1,
      minHeight: BADGE_HEIGHT,
      gap: space.one + space.half,
      paddingLeft: space.one + space.half,
      paddingRight: space.twoHalf,
      borderRadius: radius.full,
      ...composerControlSurface(theme),
    },
    downloadPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      flexShrink: 1,
      minHeight: BADGE_HEIGHT,
      gap: space.one + space.half,
      paddingHorizontal: space.twoHalf,
      borderRadius: radius.full,
      ...composerControlSurface(theme),
    },
    pillLabel: {
      flexShrink: 1,
      ...textStyles.bodySecondaryMedium,
      color: theme.text.onChatBar,
    },
    loader: {
      transform: [{ scale: LOADER_SCALE }],
    },
  });
