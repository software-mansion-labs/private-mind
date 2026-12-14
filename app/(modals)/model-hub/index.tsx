import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, StyleSheet, Text, Keyboard } from 'react-native';
import Toast from 'react-native-toast-message';
import { ScrollView } from 'react-native-gesture-handler';
import { useFocusEffect, useRouter } from 'expo-router';
import { useModelStore } from '../../../store/modelStore';
import FloatingActionButton from '../../../components/model-hub/FloatingActionButton';
import {
  BottomSheetModal,
  BottomSheetModalProvider,
} from '@gorhom/bottom-sheet';
import AddModelSheet from '../../../components/bottomSheets/AddModelSheet';
import WarningSheet, {
  WarningSheetData,
} from '../../../components/bottomSheets/WarningSheet';
import ModelManagementSheet from '../../../components/bottomSheets/ModelManagementSheet';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import { scrollIndicatorProps } from '../../../constants/scroll-indicator';
import { fontFamily, fontSizes } from '../../../styles/fontStyles';
import { Model } from '../../../database/modelRepository';
import SearchField from '../../../components/SearchField';
import QuestionIcon from '../../../assets/icons/question.svg';
import SecondaryButton from '../../../components/SecondaryButton';
import ModelHubTabs, {
  ModelHubTab,
} from '../../../components/model-hub/ModelHubTabs';
import FamilyCard from '../../../components/model-hub/FamilyCard';
import RowGroup from '../../../components/model-hub/RowGroup';
import ModelDownloadRow from '../../../components/model-hub/ModelDownloadRow';
import {
  groupModelsByFamily,
  orderFamiliesForDevice,
  DeviceModelFamily,
  ModelFamily,
} from '../../../utils/modelFamily';
import { isModelCompatible } from '../../../utils/modelCompatibility';
import { radius, space, stroke } from '../../../constants/design-system';
import { CAPPED_TEXT_MAX_SCALE } from '../../../constants/font-scale';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { CustomKeyboardAvoidingView } from '../../../components/CustomKeyboardAvoidingView';
import { useConfirm } from '../../../hooks/useConfirm';
import { useCollapseOnScroll } from '../../../hooks/useCollapseOnScroll';
import DownloadsHeaderButton, {
  useNativeDownloadsHeaderButton,
} from '../../../components/model-hub/DownloadsHeaderButton';

const HEADER_INSET = space.four;

const ModelHubScreen = () => {
  const headerHeight = useGlassScreenHeaderHeight(true);
  const { collapse: addButtonCollapse, trackScroll } = useCollapseOnScroll();
  const router = useRouter();
  const { styles, theme } = useThemedStyles(createStyles, headerHeight);

  const addModelSheetRef = useRef<BottomSheetModal | null>(null);
  const wifiWarningSheetRef = useRef<BottomSheetModal<WarningSheetData> | null>(
    null
  );
  const modelManagementSheetRef = useRef<BottomSheetModal<Model> | null>(null);

  const models = useModelStore((state) => state.models);
  const removeModelFiles = useModelStore((state) => state.removeModelFiles);
  const { confirm, ConfirmElement } = useConfirm();
  const [tab, setTab] = useState<ModelHubTab>('featured');
  const [search, setSearch] = useState('');

  const { families, mineModels } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesSearch = (m: Model) =>
      !q || m.modelName.toLowerCase().includes(q);

    if (tab === 'mine') {
      const mine = models
        .filter((m) => m.source !== 'built-in')
        .filter(matchesSearch);
      return { families: [] as DeviceModelFamily[], mineModels: mine };
    }

    const builtIns = models.filter((m) => m.source === 'built-in');
    const filtered =
      tab === 'experimental'
        ? builtIns.filter((m) => m.experimental)
        : builtIns.filter((m) => !m.experimental);

    const familyList = orderFamiliesForDevice(
      groupModelsByFamily(filtered)
        .map((fam) => ({
          ...fam,
          models: fam.models.filter(matchesSearch),
        }))
        .filter((fam) => (q ? fam.models.length > 0 : true)),
      isModelCompatible
    );

    return { families: familyList, mineModels: [] };
  }, [models, tab, search]);

  const isNavigatingRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      isNavigatingRef.current = false;
    }, [])
  );
  const navigateOnce = useCallback(
    (href: string) => {
      if (isNavigatingRef.current) return;
      isNavigatingRef.current = true;
      router.push(href);
    },
    [router]
  );
  const openDownloads = useCallback(
    () => navigateOnce('/model-hub/downloads'),
    [navigateOnce]
  );
  const nativeDownloadsButton = useNativeDownloadsHeaderButton(openDownloads);
  const openFamily = (family: ModelFamily) =>
    navigateOnce(`/model-hub/model-family/${encodeURIComponent(family.name)}`);

  const deletableDownloaded = useMemo(
    () => models.filter((m) => m.isDownloaded && m.source !== 'local'),
    [models]
  );
  const totalDownloadedSizeGB = useMemo(
    () => deletableDownloaded.reduce((sum, m) => sum + (m.modelSize ?? 0), 0),
    [deletableDownloaded]
  );

  const handleClearAll = async () => {
    if (deletableDownloaded.length === 0) return;
    const confirmed = await confirm({
      title: 'Clear all downloaded models?',
      message: `This will delete ${deletableDownloaded.length} model${
        deletableDownloaded.length === 1 ? '' : 's'
      } (${totalDownloadedSizeGB.toFixed(
        2
      )} GB) from your device. You can redownload them later.`,
      confirmLabel: 'Clear all',
    });
    if (!confirmed) return;

    for (const m of deletableDownloaded) {
      await removeModelFiles(m.id);
    }
    Toast.show({
      type: 'defaultToast',
      text1: 'All downloaded model files have been deleted',
    });
  };

  const isEmpty =
    tab === 'mine' ? mineModels.length === 0 : families.length === 0;

  const renderEmptyState = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIconWrapper}>
        <QuestionIcon
          width={12}
          height={21}
          style={{ color: theme.text.primary }}
        />
      </View>
      <View style={styles.emptyTextContainer}>
        <Text
          style={styles.emptyTitle}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {tab === 'mine' ? 'No custom models yet' : 'No models found'}
        </Text>
        <Text
          style={styles.emptySubtitle}
          maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
        >
          {tab === 'mine'
            ? 'Add a remote or local model with the + button.'
            : 'Adjust your search or switch tabs.'}
        </Text>
      </View>
      {search.length > 0 && (
        <SecondaryButton text="Clear Search" onPress={() => setSearch('')} />
      )}
    </View>
  );

  return (
    <BottomSheetModalProvider>
      <CustomKeyboardAvoidingView
        isModalScreen
        style={styles.keyboardAvoidingView}
      >
        <View style={styles.container}>
          <ScrollView
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            onScroll={trackScroll}
            scrollEventThrottle={16}
            {...scrollIndicatorProps(headerHeight)}
          >
            <View style={styles.header}>
              <ModelHubTabs
                value={tab}
                onChange={setTab}
                edgeInset={HEADER_INSET}
              />
              <SearchField
                value={search}
                onChangeText={setSearch}
                placeholder="Search models"
                accessibilityLabel="Search models"
              />
            </View>

            {isEmpty ? (
              renderEmptyState()
            ) : (
              <View style={styles.list}>
                {tab === 'mine'
                  ? mineModels.length > 0 && (
                      <RowGroup separatorInset={0}>
                        {mineModels.map((model) => (
                          <ModelDownloadRow
                            key={model.id}
                            model={model}
                            showFamilyTile
                            matchFamilyCards
                            onPress={() =>
                              modelManagementSheetRef.current?.present(model)
                            }
                            wifiWarningSheetRef={wifiWarningSheetRef}
                          />
                        ))}
                      </RowGroup>
                    )
                  : families.length > 0 && (
                      <RowGroup separatorInset={0}>
                        {families.map((family) => (
                          <FamilyCard
                            runnable={family.runnable}
                            key={family.name}
                            family={family}
                            onPress={openFamily}
                          />
                        ))}
                      </RowGroup>
                    )}

                {tab !== 'mine' && deletableDownloaded.length > 0 && (
                  <View style={styles.storageFooter}>
                    <View style={styles.storageInfo}>
                      <Text
                        style={styles.storageTitle}
                        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                      >
                        {totalDownloadedSizeGB.toFixed(2)} GB downloaded
                      </Text>
                      <Text
                        style={styles.storageSubtitle}
                        maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                      >
                        Across {deletableDownloaded.length} model
                        {deletableDownloaded.length === 1 ? '' : 's'}
                      </Text>
                    </View>
                    <SecondaryButton
                      text="Clear all"
                      onPress={handleClearAll}
                      maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
                      textStyle={{ color: theme.text.error }}
                      style={{ borderColor: theme.text.error }}
                    />
                  </View>
                )}
              </View>
            )}
          </ScrollView>
          <GlassScreenHeader
            title="Manage models"
            icon="close"
            onBack={() => router.back()}
            sheet
            nativeTrailing={nativeDownloadsButton}
            trailing={<DownloadsHeaderButton onPress={openDownloads} />}
          />

          <FloatingActionButton
            label="Add model"
            collapse={addButtonCollapse}
            testID="model-hub-add-model"
            onPress={() => {
              Keyboard.dismiss();
              addModelSheetRef.current?.present();
            }}
          />
        </View>
        <AddModelSheet bottomSheetModalRef={addModelSheetRef} />
        <WarningSheet bottomSheetModalRef={wifiWarningSheetRef} />
        <ModelManagementSheet bottomSheetModalRef={modelManagementSheetRef} />
        {ConfirmElement}
      </CustomKeyboardAvoidingView>
    </BottomSheetModalProvider>
  );
};

export default ModelHubScreen;
export { default as ErrorBoundary } from '../../../components/ScreenErrorFallback';

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    keyboardAvoidingView: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    container: {
      flex: 1,
    },
    header: {
      gap: space.four,
      paddingHorizontal: HEADER_INSET,
      paddingBottom: space.four,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      flexGrow: 1,
      paddingTop: headerHeight + space.six,
      paddingBottom: theme.insets.bottom + 16 + 56,
    },
    list: {
      gap: space.two,
      paddingHorizontal: HEADER_INSET,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      gap: space.six,
      padding: space.four,
    },
    emptyIconWrapper: {
      backgroundColor: theme.bg.softSecondary,
      width: 64,
      height: 64,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: radius.full,
    },
    emptyTextContainer: {
      alignItems: 'center',
      gap: space.two,
    },
    emptyTitle: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.lg,
      color: theme.text.primary,
    },
    emptySubtitle: {
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.regular,
      color: theme.text.defaultTertiary,
      textAlign: 'center',
    },
    storageFooter: {
      marginTop: space.two,
      padding: space.four,
      borderWidth: stroke.soft,
      borderRadius: radius.eighteen,
      borderColor: theme.border.soft,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space.three,
    },
    storageInfo: {
      flex: 1,
      gap: space.half,
    },
    storageTitle: {
      fontFamily: fontFamily.medium,
      fontSize: fontSizes.md,
      color: theme.text.primary,
    },
    storageSubtitle: {
      fontFamily: fontFamily.regular,
      fontSize: fontSizes.sm,
      color: theme.text.defaultSecondary,
    },
  });
