import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { SvgComponent } from '../../../utils/SvgComponent';
import { Feedback } from '../../../utils/Feedback';
import CameraIcon from '../../../assets/icons/camera.svg';
import ImageIcon from '../../../assets/icons/image.svg';
import AttachmentIcon from '../../../assets/icons/attachment.svg';
import LightBulbIcon from '../../../assets/icons/light_bulb.svg';
import WebIcon from '../../../assets/icons/web.svg';
import ProcessorIcon from '../../../assets/icons/processor.svg';
import MenuRow, { MENU_ROW } from '../../menu/MenuRow';
import { SWITCH_TRACK_WIDTH } from '../../../constants/switch';
import { ThemedSwitch } from '../../ThemedSwitch';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
import { CONVERSATION_MEMORY_LABEL } from '../../../constants/conversation-memory-copy';
import { fontFamily, fontSizes } from '../../../styles/fontStyles';
import { MENU, PANEL_CONTENT, PRESS_ANYWHERE, menuHeight } from './constants';

export type MenuAction = 'camera' | 'photos' | 'files';

interface Item {
  action: MenuAction;
  label: string;
  icon: SvgComponent;
  testID: string;
}

const ITEMS: Item[] = [
  {
    action: 'camera',
    label: 'Camera',
    icon: CameraIcon,
    testID: 'attachment-camera',
  },
  {
    action: 'photos',
    label: 'Photos',
    icon: ImageIcon,
    testID: 'attachment-library',
  },
  {
    action: 'files',
    label: 'Files',
    icon: AttachmentIcon,
    testID: 'attachment-document',
  },
];

interface ContextSizeEntry {
  value: string;
  blocked: boolean;
  onPress: () => void;
}

export interface MenuTools {
  contextSize?: ContextSizeEntry;
  thinkingEnabled?: boolean;
  thinkingAvailable?: boolean;
  onThinkingToggle?: () => void;
  webSearchEnabled?: boolean;
  webSearchAvailable?: boolean;
  onWebSearchToggle?: () => void;
}

interface Tool {
  key: 'think' | 'web';
  label: string;
  icon: SvgComponent;
  enabled: boolean;
  available: boolean;
  onToggle: () => void;
  rowTestID: string;
  switchTestID: string;
}

const toolsOf = ({
  thinkingEnabled = false,
  thinkingAvailable = true,
  onThinkingToggle,
  webSearchEnabled = false,
  webSearchAvailable = true,
  onWebSearchToggle,
}: MenuTools): Tool[] => [
  ...(onThinkingToggle
    ? [
        {
          key: 'think' as const,
          label: 'Think',
          icon: LightBulbIcon,
          enabled: thinkingEnabled,
          available: thinkingAvailable,
          onToggle: onThinkingToggle,
          rowTestID: 'menu-think-switch',
          switchTestID: 'menu-thinking-toggle',
        },
      ]
    : []),
  ...(onWebSearchToggle
    ? [
        {
          key: 'web' as const,
          label: 'Web search',
          icon: WebIcon,
          enabled: webSearchEnabled,
          available: webSearchAvailable,
          onToggle: onWebSearchToggle,
          rowTestID: 'menu-web-switch',
          switchTestID: 'web-search-toggle',
        },
      ]
    : []),
];

const MENU_FIXED_WIDTH =
  MENU.paddingHorizontal * 2 +
  MENU_ROW.regular.paddingHorizontal * 2 +
  MENU_ROW.regular.iconSlot +
  MENU_ROW.regular.gap * 2 +
  SWITCH_TRACK_WIDTH;
const MENU_LABEL_WIDTH = MENU.width - MENU_FIXED_WIDTH;

export const useAttachmentMenuWidth = (maxWidth: number) => {
  const { fontScale } = useWindowDimensions();
  const labelScale = Math.min(Math.max(fontScale, 1), CAPPED_TEXT_MAX_SCALE);
  return Math.min(MENU_FIXED_WIDTH + MENU_LABEL_WIDTH * labelScale, maxWidth);
};

export const attachmentMenuHeight = (tools: MenuTools) => {
  const toolRows = toolsOf(tools).length + (tools.contextSize ? 1 : 0);
  return menuHeight({
    rows: ITEMS.length + toolRows,
    dividers: toolRows > 0 ? 1 : 0,
  });
};

const flip = (tool: Tool) => {
  if (!tool.available) {
    tool.onToggle();
    return;
  }
  if (tool.enabled) Feedback.toggleOff();
  else Feedback.toggleOn();
  tool.onToggle();
};

interface Props extends MenuTools {
  width?: number;
  onSelect: (action: MenuAction) => void;
  imagesEnabled?: boolean;
  attachmentsBlocked?: boolean;
  busy?: MenuAction | null;
}

const AttachmentMenu = ({
  width = MENU.width,
  onSelect,
  imagesEnabled = true,
  attachmentsBlocked = false,
  busy = null,
  ...menuTools
}: Props) => {
  const { styles } = useThemedStyles(createStyles);
  const tools = toolsOf(menuTools);
  const { contextSize } = menuTools;
  const rowsBelowDivider = tools.length + (contextSize ? 1 : 0);

  return (
    <View
      style={[styles.root, { width, height: attachmentMenuHeight(menuTools) }]}
    >
      {ITEMS.map((item) => {
        const dimmed =
          attachmentsBlocked || (!imagesEnabled && item.action !== 'files');
        return (
          <MenuRow
            key={item.action}
            label={item.label}
            icon={item.icon}
            testID={item.testID}
            dimmed={dimmed}
            busy={busy === item.action}
            pressRetentionOffset={PRESS_ANYWHERE}
            onPress={() => onSelect(item.action)}
          />
        );
      })}
      {rowsBelowDivider > 0 && (
        <View testID="menu-divider" style={styles.divider} />
      )}
      {tools.map((tool) => (
        <MenuRow
          key={tool.key}
          label={tool.label}
          icon={tool.icon}
          testID={tool.rowTestID}
          checked={tool.enabled}
          dimmed={!tool.available}
          pressRetentionOffset={PRESS_ANYWHERE}
          onPress={() => flip(tool)}
          trailing={
            <ThemedSwitch
              testID={tool.switchTestID}
              value={tool.enabled}
              disabled={!tool.available}
              onValueChange={() => flip(tool)}
            />
          }
        />
      ))}
      {contextSize && (
        <MenuRow
          label={CONVERSATION_MEMORY_LABEL}
          accessibilityLabel={`${CONVERSATION_MEMORY_LABEL}, ${contextSize.value}`}
          icon={ProcessorIcon}
          testID="menu-context-size"
          dimmed={contextSize.blocked}
          pressRetentionOffset={PRESS_ANYWHERE}
          onPress={contextSize.blocked ? undefined : contextSize.onPress}
          trailing={
            <Text
              style={styles.value}
              testID="menu-context-size-value"
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {contextSize.value}
            </Text>
          }
        />
      )}
    </View>
  );
};

export default AttachmentMenu;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    root: {
      ...PANEL_CONTENT,
      paddingVertical: MENU.paddingVertical,
      paddingHorizontal: MENU.paddingHorizontal,
    },
    value: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultTertiary,
    },
    divider: {
      height: MENU.dividerThickness,
      marginVertical: MENU.dividerMarginVertical,
      marginHorizontal: MENU.dividerMarginHorizontal,
      backgroundColor: theme.border.soft,
    },
  });
