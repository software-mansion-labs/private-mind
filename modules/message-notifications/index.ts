import { requireOptionalNativeModule } from 'expo';

export interface ReceivedMessage {
  app: string;
  sender: string;
  conversation: string | null;
  text: string;
  time: number;
}

interface NativeMessageNotifications {
  hasAccess: () => boolean;
  recentMessages: () => Promise<ReceivedMessage[] | null>;
  openAccessSettings: () => Promise<boolean>;
}

const nativeModule = requireOptionalNativeModule<NativeMessageNotifications>(
  'MessageNotifications'
);

export const canReadMessageNotifications = (): boolean => nativeModule !== null;

export const readMessageNotifications = async (): Promise<
  ReceivedMessage[] | null
> => (await nativeModule?.recentMessages()) ?? null;

export const openMessageAccessSettings = async (): Promise<boolean> =>
  (await nativeModule?.openAccessSettings()) ?? false;
