import { act, renderHook } from '@testing-library/react-native';
import { useMessageReadAloudPlan } from '../hooks/read-aloud/useMessageReadAloudPlan';
import { useLLMStore } from '../store/llmStore';
import { readAloudPlanFor } from '../utils/read-aloud/readAloudPlan';
import type { Message } from '../database/chatRepository';

let mockSupported = true;

jest.mock('../hooks/read-aloud/useReadAloudSupported', () => ({
  useReadAloudSupported: () => mockSupported,
}));

jest.mock('../utils/read-aloud/readAloudPlan', () => {
  const actual = jest.requireActual('../utils/read-aloud/readAloudPlan');
  return { ...actual, readAloudPlanFor: jest.fn(actual.readAloudPlanFor) };
});

jest.mock('../store/llmStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useLLMStore: create(() => ({
      isGenerating: false,
      isProcessingPrompt: false,
      isBenchmarking: false,
      isLoading: false,
    })),
  };
});

jest.mock('../store/readAloudStore', () => ({
  readAloudBlockedByModel: (state: Record<string, boolean>) =>
    state.isGenerating ||
    state.isProcessingPrompt ||
    state.isBenchmarking ||
    state.isLoading,
}));

const ANSWER: Pick<Message, 'role' | 'content'> = {
  role: 'assistant',
  content: 'The weather today is sunny and the temperature will be warm.',
};

const planCalls = () => (readAloudPlanFor as jest.Mock).mock.calls.length;

const setGenerating = (isGenerating: boolean) =>
  act(() => {
    useLLMStore.setState({ isGenerating });
  });

beforeEach(() => {
  mockSupported = true;
  (readAloudPlanFor as jest.Mock).mockClear();
  useLLMStore.setState({ isGenerating: false });
});

describe('the read-aloud plan of a message', () => {
  it('is worked out once and survives a generation starting and ending elsewhere', () => {
    const { result } = renderHook(() => useMessageReadAloudPlan(ANSWER, true));
    const plan = result.current;
    expect(plan).toMatchObject({ language: 'en' });

    setGenerating(true);
    expect(result.current).toBeNull();
    setGenerating(false);

    expect(result.current).toBe(plan);
    expect(planCalls()).toBe(1);
  });

  it('is withheld on a phone that cannot read aloud', () => {
    mockSupported = false;
    const { result } = renderHook(() => useMessageReadAloudPlan(ANSWER, true));
    expect(result.current).toBeNull();
  });

  it('is not worked out for a message that does not offer it', () => {
    const { result } = renderHook(() => useMessageReadAloudPlan(ANSWER, false));
    expect(result.current).toBeNull();
    expect(planCalls()).toBe(0);
  });
});
