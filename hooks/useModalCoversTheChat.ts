import { useSegments } from 'expo-router';

const MODAL_GROUP = '(modals)';

export function useModalCoversTheChat() {
  const segments: string[] = useSegments();
  return segments[0] === MODAL_GROUP;
}
