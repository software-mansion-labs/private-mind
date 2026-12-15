import { create } from 'zustand';

export interface ToolConfirmationRequest {
  title: string;
  detail: string;
  confirmLabel: string;
  cancelLabel?: string;
}

export interface PendingToolConfirmation extends ToolConfirmationRequest {
  messageLocalId: number;
}

interface ToolConfirmationStore {
  pending: PendingToolConfirmation | null;
  ask: (
    messageLocalId: number,
    request: ToolConfirmationRequest,
    signal?: AbortSignal
  ) => Promise<boolean>;
  respond: (confirmed: boolean) => void;
}

let settle: ((confirmed: boolean) => void) | null = null;

export const useToolConfirmationStore = create<ToolConfirmationStore>(
  (set) => ({
    pending: null,
    ask: (messageLocalId, request, signal) => {
      settle?.(false);
      if (signal?.aborted) return Promise.resolve(false);
      return new Promise<boolean>((resolve) => {
        const finish = (confirmed: boolean) => {
          if (settle !== finish) return;
          settle = null;
          signal?.removeEventListener('abort', cancelOnAbort);
          set({ pending: null });
          resolve(confirmed);
        };
        const cancelOnAbort = () => finish(false);
        settle = finish;
        signal?.addEventListener('abort', cancelOnAbort);
        set({ pending: { ...request, messageLocalId } });
      });
    },
    respond: (confirmed) => settle?.(confirmed),
  })
);
