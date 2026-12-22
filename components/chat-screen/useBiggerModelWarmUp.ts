import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type { Model } from '../../database/modelRepository';
import { useModelStore } from '../../store/modelStore';
import { useSettingsStore } from '../../store/settingsStore';
import {
  forgetWhichBiggerModelsAreOutOfReach,
  warmUpBiggerModel,
} from '../../utils/biggerModelReach';
import { biggerModelOfferedTo } from './biggerModelOfferedTo';

export const useBiggerModelWarmUp = (model: Model | null | undefined) => {
  const sendsHardQuestions = useSettingsStore(
    (state) => state.sendsHardQuestionsToBiggerModel
  );
  const chosenBiggerModelId = useSettingsStore(
    (state) => state.chosenBiggerModelId
  );
  const models = useModelStore((state) => state.models);

  useEffect(() => {
    if (!sendsHardQuestions) return;
    const warmUp = () => {
      const biggerModel = biggerModelOfferedTo(model);
      if (biggerModel) void warmUpBiggerModel(biggerModel);
    };
    warmUp();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') warmUp();
    });
    let networkSeen: string | null = null;
    const stopWatchingNetwork = NetInfo.addEventListener((net) => {
      const network = `${net.type}:${String(net.isConnected)}`;
      const networkChanged = networkSeen !== null && networkSeen !== network;
      networkSeen = network;
      if (!networkChanged) return;
      forgetWhichBiggerModelsAreOutOfReach();
      warmUp();
    });
    return () => {
      appState.remove();
      stopWatchingNetwork();
    };
  }, [sendsHardQuestions, chosenBiggerModelId, models, model]);
};
