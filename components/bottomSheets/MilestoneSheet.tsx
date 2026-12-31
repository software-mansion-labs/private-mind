import React, { useEffect, useRef } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BottomSheetModal, BottomSheetView } from '@gorhom/bottom-sheet';
import { router } from 'expo-router';
import BackDismissibleSheetModal from './BackDismissibleSheetModal';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import Logo from '../../assets/icons/logo.svg';
import StarIcon from '../../assets/icons/star.svg';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { useMilestoneNudgeStore } from '../../store/milestoneNudgeStore';
import { Theme } from '../../styles/colors';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space, textStyles } from '../../constants/design-system';
import {
  LOGO_TILE_SIZE,
  LOGO_WIDTH,
  LOGO_HEIGHT,
  STAR_SIZE,
  NOT_NOW_HEIGHT,
} from '../../constants/milestone-sheet';
import {
  MILESTONE_NOT_NOW_LABEL,
  MILESTONE_RATE_LABEL,
  MILESTONE_SHARE_LABEL,
} from '../../constants/copy/milestone';
import { rateApp } from '../../utils/rateApp';
import { milestoneHeadline } from '../../utils/shareUsageCard';
import {
  milestoneDetail,
  milestoneOffersRating,
} from '../../utils/milestoneActions';

const MilestoneSheet = () => {
  const { styles, theme } = useThemedStyles(createStyles);
  const sheetRef = useRef<BottomSheetModal>(null);
  const milestonePages = useMilestoneNudgeStore(
    (state) => state.milestonePages
  );
  const milestoneTokens = useMilestoneNudgeStore(
    (state) => state.milestoneTokens
  );
  const dismissMilestone = useMilestoneNudgeStore(
    (state) => state.dismissMilestone
  );

  useEffect(() => {
    if (milestonePages === null) return;
    Keyboard.dismiss();
    sheetRef.current?.present();
  }, [milestonePages]);

  const handleDismissed = () => dismissMilestone();
  const handleNotNow = () => sheetRef.current?.dismiss();
  const handleShare = () => {
    sheetRef.current?.dismiss();
    router.push('/settings/my-private-mind');
  };
  const handleRate = () => {
    sheetRef.current?.dismiss();
    rateApp();
  };

  return (
    <BackDismissibleSheetModal
      ref={sheetRef}
      enableDynamicSizing
      onDismiss={handleDismissed}
    >
      <BottomSheetView style={styles.sheet} testID="milestone-sheet">
        <View style={styles.header}>
          <View style={styles.logoTile}>
            <Logo width={LOGO_WIDTH} height={LOGO_HEIGHT} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {milestoneHeadline(milestonePages ?? 0)}
          </Text>
          <Text style={styles.detail}>
            {milestoneDetail(Platform.OS, milestoneTokens)}
          </Text>
        </View>
        <View style={styles.actions}>
          <PrimaryButton text={MILESTONE_SHARE_LABEL} onPress={handleShare} />
          {milestoneOffersRating(Platform.OS) && (
            <SecondaryButton
              text={MILESTONE_RATE_LABEL}
              icon={
                <StarIcon
                  width={STAR_SIZE}
                  height={STAR_SIZE}
                  color={theme.text.primary}
                />
              }
              onPress={handleRate}
              style={styles.rateButton}
            />
          )}
          <Pressable
            onPress={handleNotNow}
            accessibilityRole="button"
            style={({ pressed }) => [styles.notNow, pressed && pressedOpacity]}
          >
            <Text style={styles.notNowText}>{MILESTONE_NOT_NOW_LABEL}</Text>
          </Pressable>
        </View>
      </BottomSheetView>
    </BackDismissibleSheetModal>
  );
};

export default MilestoneSheet;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    sheet: {
      paddingTop: space.four,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.three,
      gap: space.six,
      backgroundColor: theme.bg.sheet,
    },
    header: {
      alignItems: 'center',
      gap: space.two,
    },
    logoTile: {
      width: LOGO_TILE_SIZE,
      height: LOGO_TILE_SIZE,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.accentSoft,
    },
    title: {
      ...textStyles.titleSheet,
      marginTop: space.two,
      textAlign: 'center',
      color: theme.text.primary,
    },
    detail: {
      ...textStyles.bodySecondaryRegular,
      textAlign: 'center',
      color: theme.text.defaultSecondary,
    },
    actions: {
      gap: space.two,
    },
    rateButton: {
      gap: space.two,
    },
    notNow: {
      height: NOT_NOW_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notNowText: {
      ...textStyles.bodySecondaryMedium,
      color: theme.text.defaultTertiary,
    },
  });
