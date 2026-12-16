import { create } from 'zustand';

/**
 * Which full-screen prompt is on screen right now, so pop-ups never stack.
 * Previously the daily-message pop-up and the rating card were blocked for
 * the WHOLE time a period was overdue (up to two weeks), not just while the
 * "Did your period start?" check-in was actually showing.
 */
interface State {
  periodPromptOpen: boolean;
  setPeriodPromptOpen: (open: boolean) => void;
}

export const usePromptCoordinator = create<State>()((set) => ({
  periodPromptOpen: false,
  setPeriodPromptOpen: (open) => set({ periodPromptOpen: open }),
}));
