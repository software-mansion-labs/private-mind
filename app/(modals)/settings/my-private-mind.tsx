import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import type Svg from 'react-native-svg';
import Toast from 'react-native-toast-message';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import PrimaryButton from '../../../components/PrimaryButton';
import SecondaryButton from '../../../components/SecondaryButton';
import { ShareCard } from '../../../components/share/ShareCard';
import ShareIcon from '../../../assets/icons/share-arrow.svg';
import XIcon from '../../../assets/icons/social-x.svg';
import LinkedInIcon from '../../../assets/icons/social-linkedin.svg';
import {
  EMPTY_NOTE,
  POST_ON_X_LABEL,
  PRIVACY_NOTE,
  SCREEN_TITLE,
  SHARE_BUTTON_LABEL,
  SHARE_FAILED_TOAST,
  SHARE_ON_LINKEDIN_LABEL,
} from '../../../constants/copy/share';
import { space, textStyles } from '../../../constants/design-system';
import {
  MAX_CARD_WIDTH,
  NETWORK_ICON_SIZE,
  SHARE_CARD_RADIUS,
  SHARE_ICON_SIZE,
} from '../../../constants/share-card';
import { type SocialNetwork } from '../../../constants/social-share';
import { loadUsageTotals } from '../../../database/usageStatsRepository';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { type UsageSummary, summarizeUsage } from '../../../utils/usageStats';
import {
  buildUsageShareMessage,
  shareCardContent,
  shareUsageCard,
  thisPhoneName,
} from '../../../utils/shareUsageCard';
import { postToNetwork } from '../../../utils/socialShare';
import { useContentDimensions } from '../../../hooks/useContentDimensions';

export default function MyPrivateMindScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { styles, theme } = useThemedStyles(createStyles, headerHeight);
  const { width: windowWidth } = useContentDimensions();
  const cardRef = useRef<Svg>(null);
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [sharing, setSharing] = useState(false);
  const deviceName = useMemo(thisPhoneName, []);
  const cardWidth = Math.min(windowWidth - space.four * 2, MAX_CARD_WIDTH);

  useEffect(() => {
    let cancelled = false;
    loadUsageTotals(db)
      .then((totals) => {
        if (!cancelled) setSummary(summarizeUsage(totals));
      })
      .catch((error) => console.warn('Loading usage stats failed:', error));
    return () => {
      cancelled = true;
    };
  }, [db]);

  const handleBack = () => router.back();

  const renderCard = () =>
    new Promise<string>((resolve, reject) => {
      const card = cardRef.current;
      if (!card) {
        reject(new Error('The card is not on screen'));
        return;
      }
      card.toDataURL(resolve);
    });

  const runShare = async (share: (summary: UsageSummary) => Promise<void>) => {
    if (!summary) return;
    setSharing(true);
    try {
      await share(summary);
    } catch (error) {
      console.warn('Sharing the card failed:', error);
      Toast.show({ type: 'defaultToast', text1: SHARE_FAILED_TOAST });
    } finally {
      setSharing(false);
    }
  };

  const handleShare = () =>
    runShare(async (shown) =>
      shareUsageCard(
        await renderCard(),
        buildUsageShareMessage(shown, deviceName)
      )
    );

  const postTo = (network: SocialNetwork) =>
    runShare((shown) => postToNetwork(network, shown, deviceName, renderCard));

  const handlePostOnX = () => postTo('x');
  const handleShareOnLinkedIn = () => postTo('linkedin');

  const note = summary && summary.tokens === 0 ? EMPTY_NOTE : PRIVACY_NOTE;

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cardFrame} testID="my-private-mind-card">
          {summary && (
            <ShareCard
              ref={cardRef}
              content={shareCardContent(summary, deviceName)}
              width={cardWidth}
            />
          )}
        </View>
        <Text style={styles.note}>{note}</Text>
        <PrimaryButton
          text={SHARE_BUTTON_LABEL}
          icon={
            <ShareIcon
              width={SHARE_ICON_SIZE}
              height={SHARE_ICON_SIZE}
              color={theme.text.contrastPrimary}
            />
          }
          onPress={handleShare}
          disabled={!summary || sharing}
        />
        <View style={styles.quickTargets}>
          <SecondaryButton
            text=""
            icon={
              <XIcon
                width={NETWORK_ICON_SIZE}
                height={NETWORK_ICON_SIZE}
                color={theme.text.primary}
              />
            }
            accessibilityRole="button"
            accessibilityLabel={POST_ON_X_LABEL}
            onPress={handlePostOnX}
            disabled={!summary || sharing}
            style={styles.quickTarget}
          />
          <SecondaryButton
            text=""
            icon={
              <LinkedInIcon
                width={NETWORK_ICON_SIZE}
                height={NETWORK_ICON_SIZE}
                color={theme.text.primary}
              />
            }
            accessibilityRole="button"
            accessibilityLabel={SHARE_ON_LINKEDIN_LABEL}
            onPress={handleShareOnLinkedIn}
            disabled={!summary || sharing}
            style={styles.quickTarget}
          />
        </View>
      </ScrollView>
      <GlassScreenHeader title={SCREEN_TITLE} onBack={handleBack} sheet />
    </View>
  );
}

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    content: {
      paddingTop: headerHeight + space.four,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
      gap: space.five,
      alignItems: 'center',
    },
    cardFrame: {
      borderRadius: SHARE_CARD_RADIUS,
      borderCurve: 'continuous',
      overflow: 'hidden',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border.popover,
    },
    quickTargets: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      gap: space.two,
    },
    quickTarget: {
      flex: 1,
    },
    note: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
      textAlign: 'center',
    },
  });
