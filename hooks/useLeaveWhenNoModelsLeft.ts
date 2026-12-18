import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useDrawerStatus } from 'expo-router/drawer';
import { useModelStore } from '../store/modelStore';

export const useLeaveWhenNoModelsLeft = (
  phantomModelId: number | undefined
) => {
  const noModelsLeft = useModelStore(
    (state) => state.downloadedModels.length === 0
  );
  const drawerOpen = useDrawerStatus() === 'open';

  useFocusEffect(
    useCallback(() => {
      if (drawerOpen || phantomModelId === undefined || !noModelsLeft) return;
      router.replace('/');
    }, [drawerOpen, phantomModelId, noModelsLeft])
  );
};
