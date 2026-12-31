import { create } from 'zustand';

interface ChatHeaderState {
  bottom: number | null;
  railHeldAside: boolean;
  setBottom: (bottom: number | null) => void;
  setRailHeldAside: (railHeldAside: boolean) => void;
}

export const useChatHeaderStore = create<ChatHeaderState>((set) => ({
  bottom: null,
  railHeldAside: false,
  setBottom: (bottom) => set({ bottom }),
  setRailHeldAside: (railHeldAside) => set({ railHeldAside }),
}));
