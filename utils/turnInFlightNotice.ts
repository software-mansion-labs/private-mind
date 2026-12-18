import Toast from 'react-native-toast-message';
import type { FoldSide } from '../constants/fold';

export const TURN_IN_FLIGHT_MESSAGE =
  'Wait for the response to finish or stop it first.';

export const showTurnInFlightNotice = (foldSide?: FoldSide): void => {
  Toast.show({
    type: 'defaultToast',
    text1: TURN_IN_FLIGHT_MESSAGE,
    props: foldSide && { foldSide },
  });
};
