import { useShallow } from 'zustand/react/shallow';
import type { HostedPlace } from '../constants/hosted-models';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { hostedPlaceOf } from '../utils/hostedModel';

export const useHostedPlace = (): HostedPlace | null =>
  useAnsweringModelStore(useShallow((state) => hostedPlaceOf(state.model)));
