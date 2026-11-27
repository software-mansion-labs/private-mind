import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useSettingsStore } from '../../store/settingsStore';
import type { Model } from '../../database/modelRepository';
import type { ConversationMemory } from '../../constants/context-window';
import {
  chatContextSizeFor,
  type ChatContextSize,
  contextSizeOptionsFor,
  type ContextSizeDevice,
  type ContextSizeOption,
  effectiveContextSize,
} from '../../utils/contextSizeOptions';
import {
  isModelCompatibleWithRam,
  thisDeviceName,
} from '../../utils/modelCompatibility';
import { deviceMemoryGBOrZero } from '../../utils/deviceMemory';
import { useModelContextCapacityStore } from '../../store/modelContextCapacityStore';
import { Feedback } from '../../utils/Feedback';
import {
  CONTEXT_SIZE_AUTO_HEADER,
  CONTEXT_SIZE_MANUAL_HEADER,
  CONTEXT_SIZE_MODEL_LIMIT_HELP,
  CONVERSATION_MEMORY_LABEL,
  CONVERSATION_MEMORY_OPTION_LABELS,
} from '../../constants/conversation-memory-copy';
import { CAPPED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { space } from '../../constants/design-system';
import { fontFamily, fontSizes, lineHeights } from '../../styles/fontStyles';
import { Theme } from '../../styles/colors';
import ModelBadge from '../model-hub/ModelBadge';
import SettingsRowGroup from './SettingsRowGroup';
import SectionHeader from '../model-hub/SectionHeader';
import CheckIcon from '../../assets/icons/check.svg';
import { dimmedOpacity, pressedOpacity } from '../../styles/pressable';

const CHECK_SIZE = 20;
const LABEL_LINE_MIN_HEIGHT = 24;

const useContextSizeDevice = (): ContextSizeDevice =>
  useMemo(
    () => ({
      deviceRamGB: deviceMemoryGBOrZero(),
      deviceName: thisDeviceName(),
    }),
    []
  );

export const useContextSizeLabel = (): string => {
  const chosen = useSettingsStore((state) => state.conversationMemory);
  return CONVERSATION_MEMORY_OPTION_LABELS[
    effectiveContextSize(chosen, deviceMemoryGBOrZero())
  ];
};

export const useChatContextSize = (
  model: Model | null | undefined,
  thinkingEnabled: boolean
): ChatContextSize => {
  const chosen = useSettingsStore((state) => state.conversationMemory);
  const modelCapacityTokens = useModelContextCapacityStore((state) =>
    model ? state.lastKnown[model.id] : undefined
  );
  return useMemo(() => {
    const deviceRamGB = deviceMemoryGBOrZero();
    return chatContextSizeFor({
      chosen,
      deviceRamGB,
      model,
      modelCapacityTokens,
      modelFitsDevice: model
        ? isModelCompatibleWithRam(model, deviceRamGB)
        : false,
      thinking: thinkingEnabled,
    });
  }, [chosen, model, modelCapacityTokens, thinkingEnabled]);
};

interface Props {
  disabled?: boolean;
  label?: string;
  testIDPrefix?: string;
}

export const ContextSizeSelector = ({
  disabled = false,
  label = CONVERSATION_MEMORY_LABEL,
  testIDPrefix = 'context-size',
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const chosen = useSettingsStore((state) => state.conversationMemory);
  const setConversationMemory = useSettingsStore(
    (state) => state.setConversationMemory
  );
  const device = useContextSizeDevice();
  const options = useMemo(() => contextSizeOptionsFor(device), [device]);
  const selected = effectiveContextSize(chosen, device.deviceRamGB);

  const handleSelect = (level: ConversationMemory) => {
    if (level === selected) return;
    Feedback.toggleOn();
    setConversationMemory(level);
  };

  const renderOption = (option: ContextSizeOption) => {
    const checked = option.level === selected;
    const blocked = disabled || option.disabled;
    const handlePress = () => handleSelect(option.level);
    return (
      <Pressable
        key={option.level}
        onPress={handlePress}
        disabled={blocked}
        accessibilityRole="radio"
        accessibilityLabel={option.label}
        accessibilityHint={option.description}
        accessibilityState={{ checked, disabled: blocked }}
        testID={`${testIDPrefix}-${option.level}`}
        style={({ pressed }) => [
          styles.option,
          checked && styles.optionChecked,
          blocked && dimmedOpacity,
          pressed && pressedOpacity,
        ]}
      >
        <View style={styles.labelLine}>
          <Text
            style={[styles.optionLabel, checked && styles.optionLabelChecked]}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {option.label}
          </Text>
          {option.size && <ModelBadge label={option.size} color="neutral" />}
          <View style={styles.labelLineEnd}>
            {checked && (
              <CheckIcon
                width={CHECK_SIZE}
                height={CHECK_SIZE}
                style={styles.check}
                testID={`${testIDPrefix}-${option.level}-check`}
              />
            )}
          </View>
        </View>
        <Text
          style={styles.description}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {option.description}
        </Text>
        {option.note && (
          <Text
            style={styles.note}
            testID={`${testIDPrefix}-${option.level}-note`}
            maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
          >
            {option.note}
          </Text>
        )}
      </Pressable>
    );
  };

  const automatic = options.filter((option) => option.level === 'auto');
  const manual = options.filter((option) => option.level !== 'auto');
  const selectedManualIndex = manual.findIndex(
    (option) => option.level === selected
  );

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.group}
      testID={`${testIDPrefix}-group`}
    >
      <View style={styles.section}>
        <SectionHeader title={CONTEXT_SIZE_AUTO_HEADER} />
        <SettingsRowGroup separatorInset={0}>
          {automatic.map(renderOption)}
        </SettingsRowGroup>
      </View>
      <View style={styles.section}>
        <SectionHeader title={CONTEXT_SIZE_MANUAL_HEADER} />
        <SettingsRowGroup
          separatorInset={0}
          selectedIndex={
            selectedManualIndex < 0 ? undefined : selectedManualIndex
          }
        >
          {manual.map(renderOption)}
        </SettingsRowGroup>
        <Text
          style={styles.help}
          testID={`${testIDPrefix}-model-limit-help`}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {CONTEXT_SIZE_MODEL_LIMIT_HELP}
        </Text>
      </View>
    </View>
  );
};

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    group: {
      gap: space.six,
    },
    section: {
      gap: space.two,
    },
    option: {
      gap: space.half,
      paddingVertical: space.three,
      paddingHorizontal: space.four,
    },
    labelLine: {
      minHeight: LABEL_LINE_MIN_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    labelLineEnd: {
      flex: 1,
      alignItems: 'flex-end',
    },
    optionChecked: {
      backgroundColor: theme.bg.accentSoft,
    },
    check: {
      color: theme.text.accent,
    },
    optionLabel: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      lineHeight: lineHeights.md,
      color: theme.text.primary,
    },
    optionLabelChecked: {
      color: theme.text.accent,
    },
    description: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
    help: {
      paddingHorizontal: space.four,
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
    note: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.xs,
      lineHeight: lineHeights.xs,
      color: theme.text.defaultTertiary,
    },
  });
