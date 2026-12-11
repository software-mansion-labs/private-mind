import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import Toast from 'react-native-toast-message';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { SettingsGroup } from '../../../components/settings/SettingsGroup';
import { SettingsRow } from '../../../components/settings/SettingsRow';
import GithubIcon from '../../../assets/icons/github.svg';
import WebIcon from '../../../assets/icons/web.svg';
import LockIcon from '../../../assets/icons/lock.svg';
import TrashIcon from '../../../assets/icons/trash.svg';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { useConfirm } from '../../../hooks/useConfirm';
import { Theme } from '../../../styles/colors';
import { space, textStyles } from '../../../constants/design-system';
import { Feedback } from '../../../utils/Feedback';
import { clearWebsiteData } from '../../../modules/web-session';
import { resetAnnouncedSitePermissions } from '../../../utils/web/sitePermissions';
import {
  WEBSITES_GITHUB_LABEL,
  WEBSITES_GITHUB_SIGN_IN_URL,
  WEBSITES_OTHER_LABEL,
  WEBSITES_PERMISSIONS_DESCRIPTION,
  WEBSITES_PERMISSIONS_TITLE,
  WEBSITES_SCREEN_TITLE,
  WEBSITES_SIGN_IN_DESCRIPTION,
  WEBSITES_SIGN_IN_TITLE,
  WEBSITES_SIGN_OUT_CONFIRM_LABEL,
  WEBSITES_SIGN_OUT_CONFIRM_MESSAGE,
  WEBSITES_SIGN_OUT_CONFIRM_TITLE,
  WEBSITES_SIGN_OUT_LABEL,
  WEBSITES_SIGN_OUT_TITLE,
  WEBSITES_SIGN_OUT_UNAVAILABLE,
  WEBSITES_SIGNED_OUT_TOAST,
} from '../../../constants/copy/websites';

const ROW_ICON_SIZE = 20;

export default function WebsitesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles } = useThemedStyles(createStyles);
  const { confirm, ConfirmElement } = useConfirm();

  const openBrowser = (url?: string) =>
    router.push({ pathname: '/settings/web-browser', params: { url } });

  const handleSignOut = useCallback(async () => {
    const confirmed = await confirm({
      title: WEBSITES_SIGN_OUT_CONFIRM_TITLE,
      message: WEBSITES_SIGN_OUT_CONFIRM_MESSAGE,
      confirmLabel: WEBSITES_SIGN_OUT_CONFIRM_LABEL,
    });
    if (!confirmed) return;
    const cleared = await clearWebsiteData().catch(() => false);
    if (!cleared) {
      Toast.show({
        type: 'defaultToast',
        text1: WEBSITES_SIGN_OUT_UNAVAILABLE,
      });
      return;
    }
    resetAnnouncedSitePermissions();
    Feedback.destructive();
    Toast.show({ type: 'defaultToast', text1: WEBSITES_SIGNED_OUT_TOAST });
  }, [confirm]);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: headerHeight + space.six,
            paddingBottom: insets.bottom + space.four,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <SettingsGroup
          title={WEBSITES_SIGN_IN_TITLE}
          description={WEBSITES_SIGN_IN_DESCRIPTION}
        >
          <SettingsRow
            label={WEBSITES_GITHUB_LABEL}
            icon={
              <GithubIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
            }
            showChevron
            onPress={() => openBrowser(WEBSITES_GITHUB_SIGN_IN_URL)}
            testID="websites-github"
          />
          <SettingsRow
            label={WEBSITES_OTHER_LABEL}
            icon={
              <WebIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.rowIcon}
              />
            }
            showChevron
            onPress={() => openBrowser()}
            testID="websites-other"
          />
        </SettingsGroup>
        <SettingsGroup title={WEBSITES_SIGN_OUT_TITLE}>
          <SettingsRow
            label={WEBSITES_SIGN_OUT_LABEL}
            icon={
              <TrashIcon
                width={ROW_ICON_SIZE}
                height={ROW_ICON_SIZE}
                style={styles.destructiveIcon}
              />
            }
            destructive
            onPress={handleSignOut}
            testID="websites-sign-out"
          />
        </SettingsGroup>
        <View style={styles.note}>
          <View style={styles.noteTitleRow}>
            <LockIcon
              width={ROW_ICON_SIZE}
              height={ROW_ICON_SIZE}
              style={styles.rowIcon}
            />
            <Text style={styles.noteTitle} accessibilityRole="header">
              {WEBSITES_PERMISSIONS_TITLE}
            </Text>
          </View>
          <Text style={styles.noteBody}>
            {WEBSITES_PERMISSIONS_DESCRIPTION}
          </Text>
        </View>
      </ScrollView>
      <GlassScreenHeader
        title={WEBSITES_SCREEN_TITLE}
        onBack={() => router.back()}
        sheet
      />
      {ConfirmElement}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    container: {
      flexGrow: 1,
      paddingHorizontal: space.four,
      gap: space.six,
    },
    rowIcon: {
      color: theme.text.primary,
    },
    destructiveIcon: {
      color: theme.text.error,
    },
    note: {
      gap: space.two,
      paddingHorizontal: space.one,
    },
    noteTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
    },
    noteTitle: {
      ...textStyles.bodyPrimaryMedium,
      color: theme.text.primary,
    },
    noteBody: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
  });
