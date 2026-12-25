import { renderHook } from '@testing-library/react-native';
import { useDocumentReaderWarmUp } from '../components/chat-screen/useDocumentReaderWarmUp';
import type { Model } from '../database/modelRepository';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';
import { warmUpBiggerModel } from '../utils/biggerModelReach';

jest.mock('../utils/biggerModelReach', () => ({
  warmUpBiggerModel: jest.fn(async () => {}),
}));

const onPhone = { id: 1, modelPath: 'file:///models/small.pte' } as Model;
const onComputer = {
  id: 2,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
} as Model;

beforeEach(() => {
  (warmUpBiggerModel as jest.Mock).mockClear();
  useSettingsStore.setState(useSettingsStore.getInitialState());
  useModelStore.setState({ models: [onPhone, onComputer] });
});

it('wakes the model on the computer as soon as the chat has a document', () => {
  const { rerender } = renderHook(
    ({ hasDocuments }: { hasDocuments: boolean }) =>
      useDocumentReaderWarmUp(onPhone, hasDocuments),
    { initialProps: { hasDocuments: false } }
  );

  expect(warmUpBiggerModel).not.toHaveBeenCalled();

  rerender({ hasDocuments: true });

  expect(warmUpBiggerModel).toHaveBeenCalledWith(onComputer);
});

it('wakes nothing when documents stay on the phone', () => {
  useSettingsStore.getState().setSendsDocumentsToOwnComputer(false);

  renderHook(() => useDocumentReaderWarmUp(onPhone, true));

  expect(warmUpBiggerModel).not.toHaveBeenCalled();
});
