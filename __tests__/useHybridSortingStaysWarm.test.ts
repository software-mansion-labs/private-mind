import { renderHook } from '@testing-library/react-native';
import { useHybridSortingStaysWarm } from '../components/chat-screen/useHybridSortingStaysWarm';
import type { Model } from '../database/modelRepository';
import { keepUtilityPrefixWarm, useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';
import { hybridSortingPrefix } from '../utils/hybridRouter';

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    keepUtilityPrefixWarm: jest.fn(),
    useLLMStore: create(() => ({ model: null, isLoading: false })),
  };
});

const onPhone = { id: 1, modelPath: 'file:///models/small.pte' } as Model;
const onComputer = {
  id: 2,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
} as Model;

const lastKept = () =>
  (keepUtilityPrefixWarm as jest.Mock).mock.calls.at(-1)?.[0];

beforeEach(() => {
  (keepUtilityPrefixWarm as jest.Mock).mockClear();
  useSettingsStore.setState(useSettingsStore.getInitialState());
  useModelStore.setState({ models: [onPhone, onComputer] });
  useLLMStore.setState({ model: onPhone, isLoading: false });
});

it('keeps nothing in the model memory while hard questions stay on the phone', () => {
  renderHook(() => useHybridSortingStaysWarm(onPhone));

  expect(lastKept()).toBeNull();
});

it('keeps the sorting prompt ready once hard questions may go to the bigger model', () => {
  useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

  renderHook(() => useHybridSortingStaysWarm(onPhone));

  expect(lastKept()).toBe(hybridSortingPrefix);
});

it('lets the sorting prompt go when hard questions are kept on the phone again', () => {
  useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);
  const { rerender } = renderHook(() => useHybridSortingStaysWarm(onPhone));
  expect(lastKept()).toBe(hybridSortingPrefix);

  useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(false);
  rerender({});

  expect(lastKept()).toBeNull();
});

it('waits for the model to finish loading', () => {
  useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);
  useLLMStore.setState({ isLoading: true });
  const { rerender } = renderHook(() => useHybridSortingStaysWarm(onPhone));
  expect(lastKept()).toBeNull();

  useLLMStore.setState({ isLoading: false });
  rerender({});

  expect(lastKept()).toBe(hybridSortingPrefix);
});

it('keeps nothing for a chat answered by a connected model', () => {
  useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

  renderHook(() => useHybridSortingStaysWarm(onComputer));

  expect(lastKept()).toBeNull();
});
