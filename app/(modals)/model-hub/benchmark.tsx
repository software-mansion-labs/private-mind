import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, StyleSheet } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BottomSheetModal,
  BottomSheetModalProvider,
} from '@gorhom/bottom-sheet';
import { useModelStore } from '../../../store/modelStore';
import { useThemedStyles } from '../../../hooks/useThemedStyles';
import { Theme } from '../../../styles/colors';
import {
  BenchmarkResult,
  deleteBenchmark,
  getAllBenchmarks,
  getBenchmarkById,
} from '../../../database/benchmarkRepository';
import { Model } from '../../../database/modelRepository';
import { ModelSelector } from '../../../components/benchmark/ModelSelector';
import PrimaryButton from '../../../components/PrimaryButton';
import { BenchmarkModal } from '../../../components/benchmark/BenchmarkModal';
import BenchmarkResultSheet, {
  BenchmarkResultSheetData,
} from '../../../components/bottomSheets/BenchmarkResultSheet';
import BenchmarkHistory from '../../../components/benchmark/BenchmarkHistory';
import { SettingsSection } from '../../../components/settings/SettingsSection';
import useBenchmarkRunner from '../../../hooks/useBenchmarkRunner';
import GlassScreenHeader, {
  useGlassScreenHeaderHeight,
} from '../../../components/GlassScreenHeader';
import { space } from '../../../constants/design-system';

const BenchmarkScreen = () => {
  const headerHeight = useGlassScreenHeaderHeight(true);
  const bottomSheetModalRef =
    useRef<BottomSheetModal<BenchmarkResultSheetData>>(null);
  const { styles } = useThemedStyles(createStyles, headerHeight);
  const db = useSQLiteContext();
  const getModelById = useModelStore((state) => state.getModelById);
  const router = useRouter();
  const { modelId } = useLocalSearchParams<{ modelId?: string }>();
  const selectedModel = useModelStore((state) =>
    modelId
      ? state.models.find((candidate) => candidate.id === Number(modelId))
      : undefined
  );
  const selectModel = useCallback(
    (model: Model) => router.setParams({ modelId: String(model.id) }),
    [router]
  );
  const [benchmarkList, setBenchmarkList] = useState<BenchmarkResult[]>([]);

  const handleBenchmarkComplete = useCallback(
    async (newBenchmarkId: number) => {
      await loadBenchmarks();

      const newResult = await getBenchmarkById(db, newBenchmarkId);
      if (newResult) {
        bottomSheetModalRef.current?.present({
          ...newResult,
          model: getModelById(newResult.modelId!),
        });
      }
    },
    [db, getModelById]
  );

  const { isRunning, isSuccess, timer, startBenchmark, cancelBenchmark } =
    useBenchmarkRunner({ onComplete: handleBenchmarkComplete });

  const loadBenchmarks = useCallback(async () => {
    const history = await getAllBenchmarks(db);
    setBenchmarkList(history);
  }, [db]);

  useEffect(() => {
    loadBenchmarks();
  }, [loadBenchmarks]);

  const handleDelete = async (benchmarkId: number) => {
    await deleteBenchmark(db, benchmarkId);
    await loadBenchmarks();
  };

  return (
    <BottomSheetModalProvider>
      <View style={styles.container}>
        <BenchmarkHistory
          modalRef={bottomSheetModalRef}
          benchmarkList={benchmarkList}
          topInset={headerHeight}
          contentContainerStyle={styles.listContent}
          header={
            <View style={styles.header}>
              <SettingsSection title="Model">
                <ModelSelector model={selectedModel} onSelect={selectModel} />
                <PrimaryButton
                  disabled={!selectedModel || isRunning}
                  text="Run benchmark"
                  style={styles.runButton}
                  onPress={() => startBenchmark(selectedModel)}
                />
              </SettingsSection>
              <SettingsSection title="History" />
            </View>
          }
        />
      </View>

      <GlassScreenHeader title="Benchmark" onBack={() => router.back()} sheet />

      <BenchmarkModal
        isVisible={isRunning}
        timer={timer}
        selectedModel={selectedModel}
        showSuccess={isSuccess}
        handleCancel={cancelBenchmark}
      />

      <BenchmarkResultSheet
        bottomSheetModalRef={bottomSheetModalRef}
        handleDelete={handleDelete}
      />
    </BottomSheetModalProvider>
  );
};

export default BenchmarkScreen;

const createStyles = (theme: Theme, headerHeight: number) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.bg.softPrimary,
    },
    listContent: {
      paddingTop: headerHeight + space.six,
      paddingHorizontal: space.four,
    },
    header: {
      gap: space.six,
      marginBottom: space.two,
    },
    runButton: {
      marginTop: space.two,
    },
  });
