import { create } from 'zustand';

interface MilestoneNudgeStore {
  milestonePages: number | null;
  milestoneTokens: number;
  showMilestone: (pages: number, tokens: number) => void;
  dismissMilestone: () => void;
}

export const useMilestoneNudgeStore = create<MilestoneNudgeStore>((set) => ({
  milestonePages: null,
  milestoneTokens: 0,
  showMilestone: (pages, tokens) =>
    set({ milestonePages: pages, milestoneTokens: tokens }),
  dismissMilestone: () => set({ milestonePages: null }),
}));
