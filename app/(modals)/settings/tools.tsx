import React, { useCallback } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { SettingsGroup } from '../../../components/settings/SettingsGroup';
import SettingsRowGroup from '../../../components/settings/SettingsRowGroup';
import { SettingsToggleRow } from '../../../components/settings/SettingsToggleRow';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useSettingsStore } from '../../../store/settingsStore';
import {
  platformOfTools,
  toolGroupsOn,
  type ToolGroup,
  type ToolPlatform,
} from '../../../constants/tool-groups';
import {
  TOOLS_SETTINGS_ASKS_FIRST_NOTE,
  TOOLS_SETTINGS_GROUPS_SECTION,
  TOOLS_SETTINGS_MASTER_DESCRIPTION,
  TOOLS_SETTINGS_MASTER_LABEL,
  TOOLS_SETTINGS_TITLE,
  toolGroupCopy,
} from '../../../constants/copy/tools-settings';
import { Theme } from '../../../styles/colors';
import { space } from '../../../constants/design-system';

interface ToolGroupRowProps {
  group: ToolGroup;
  platform: ToolPlatform;
  enabled: boolean;
  disabled: boolean;
}

const ToolGroupRow = ({
  group,
  platform,
  enabled,
  disabled,
}: ToolGroupRowProps) => {
  const setToolGroupEnabled = useSettingsStore(
    (state) => state.setToolGroupEnabled
  );
  const copy = toolGroupCopy(group.id, platform);

  const handleValueChange = useCallback(
    (value: boolean) => setToolGroupEnabled(group.id, value),
    [group.id, setToolGroupEnabled]
  );

  return (
    <SettingsToggleRow
      label={copy.label}
      description={copy.description}
      value={enabled}
      onValueChange={handleValueChange}
      disabled={disabled}
      testID={`tool-group-${group.id}-switch`}
    />
  );
};

export default function ToolsSettingsScreen() {
  const router = useRouter();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const toolCallingEnabled = useSettingsStore(
    (state) => state.toolCallingEnabled
  );
  const setToolCallingEnabled = useSettingsStore(
    (state) => state.setToolCallingEnabled
  );
  const disabledToolGroups = useSettingsStore(
    (state) => state.disabledToolGroups
  );
  const platform = platformOfTools(Platform.OS);
  const groups = toolGroupsOn(platform);

  const handleBack = useCallback(() => router.back(), [router]);

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <SettingsRowGroup separatorInset={0}>
          <SettingsToggleRow
            label={TOOLS_SETTINGS_MASTER_LABEL}
            description={TOOLS_SETTINGS_MASTER_DESCRIPTION}
            value={toolCallingEnabled}
            onValueChange={setToolCallingEnabled}
            testID="settings-tools-switch"
          />
        </SettingsRowGroup>
        <SettingsGroup
          title={TOOLS_SETTINGS_GROUPS_SECTION}
          description={TOOLS_SETTINGS_ASKS_FIRST_NOTE}
        >
          {groups.map((group) => (
            <ToolGroupRow
              key={group.id}
              group={group}
              platform={platform}
              enabled={!disabledToolGroups.includes(group.id)}
              disabled={!toolCallingEnabled}
            />
          ))}
        </SettingsGroup>
      </ScrollView>
      <GlassScreenHeader
        title={TOOLS_SETTINGS_TITLE}
        onBack={handleBack}
        sheet
      />
    </View>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    scrollContent: {
      gap: space.six,
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
    },
  });
