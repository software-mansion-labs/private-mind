import { create } from 'zustand';
import type { Model } from '../database/modelRepository';

interface AnsweringModelStore {
  model: Model | null;
}

export const useAnsweringModelStore = create<AnsweringModelStore>(() => ({
  model: null,
}));
