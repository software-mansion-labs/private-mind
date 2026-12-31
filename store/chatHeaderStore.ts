import { create } from 'zustand';

interface ChatHeaderState {
  bottom: number | null;
  setBottom: (bottom: number | null) => void;
}

export const useChatHeaderStore = create<ChatHeaderState>((set) => ({
  bottom: null,
  setBottom: (bottom) => set({ bottom }),
}));
