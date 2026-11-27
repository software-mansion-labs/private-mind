import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import DeviceInfo from 'react-native-device-info';
import ContextSizeScreen from '../app/(modals)/settings/context-size';
import { useSettingsStore } from '../store/settingsStore';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import type { Model } from '../database/modelRepository';
import {
  forgetModelContextCapacities,
  rememberModelContextCapacity,
} from '../utils/modelContextCapacity';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack }),
}));

jest.mock('react-native-gesture-handler', () => {
  const { Pressable, ScrollView } = require('react-native');
  return { Pressable, ScrollView };
});

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('../components/GlassScreenHeader', () => {
  const { Pressable, Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ title, onBack }: { title: string; onBack: () => void }) => (
      <Pressable onPress={onBack} testID="header-back">
        <Text>{title}</Text>
      </Pressable>
    ),
    useGlassScreenHeaderHeight: () => 0,
  };
});

const mockLastUsedModel: { current: Model | null } = { current: null };
jest.mock('../hooks/useLastUsedModel', () => ({
  useLastUsedModel: () => mockLastUsedModel.current,
}));

jest.mock('../utils/Feedback', () => ({
  Feedback: { toggleOn: jest.fn(), toggleOff: jest.fn() },
}));

const GB = 1024 * 1024 * 1024;
const mockTotalMemory = DeviceInfo.getTotalMemorySync as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockTotalMemory.mockReturnValue(12 * GB);
  mockLastUsedModel.current = null;
  forgetModelContextCapacities();
  useSettingsStore.setState({ conversationMemory: 'auto' });
  useLLMStore.setState({
    model: null,
    isGenerating: false,
    isProcessingPrompt: false,
  });
  useModelStore.setState({ downloadedModels: [] });
});

const downloaded = {
  id: 11,
  modelName: 'LFM 3 - 1.7B',
  source: 'remote',
  isDownloaded: true,
  modelPath: '/models/lfm3.pte',
  tokenizerPath: '/models/tokenizer.json',
  tokenizerConfigPath: '/models/tokenizer_config.json',
} as Model;

const smallVision = {
  id: 23,
  modelName: 'LFM 2.5 VL - 450M',
  source: 'remote',
  isDownloaded: true,
  modelPath: '/models/lfm-vl-450m.pte',
  tokenizerPath: '/models/tokenizer.json',
  tokenizerConfigPath: '/models/tokenizer_config.json',
  vision: true,
} as Model;

const expectDeviceSizes = () => {
  expect(screen.getByTestId('context-size-low')).toHaveTextContent(/2k/);
  expect(screen.getByTestId('context-size-medium')).toHaveTextContent(/4k/);
  expect(screen.getByTestId('context-size-high')).toHaveTextContent(/8k/);
};

describe('the Context size page', () => {
  it('lists the four sizes under the Context size title', () => {
    render(<ContextSizeScreen />);
    expect(screen.getByText('Context size')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(4);
  });

  it('stores the size that was picked', () => {
    render(<ContextSizeScreen />);
    fireEvent.press(screen.getByTestId('context-size-low'));
    expect(useSettingsStore.getState().conversationMemory).toBe('low');
  });

  it('goes back from the header', () => {
    render(<ContextSizeScreen />);
    fireEvent.press(screen.getByTestId('header-back'));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('holds the choice while an answer is being generated', () => {
    useLLMStore.setState({ isGenerating: true });
    render(<ContextSizeScreen />);
    fireEvent.press(screen.getByTestId('context-size-low'));
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
  });

  it('holds the choice while the prompt for an answer is being prepared', () => {
    useLLMStore.setState({ isProcessingPrompt: true });
    render(<ContextSizeScreen />);
    fireEvent.press(screen.getByTestId('context-size-low'));
    expect(useSettingsStore.getState().conversationMemory).toBe('auto');
  });

  it("shows the device's sizes whatever model is selected", () => {
    rememberModelContextCapacity(smallVision.id, 2048);
    useModelStore.setState({ downloadedModels: [smallVision, downloaded] });
    useLLMStore.setState({ model: smallVision });
    mockLastUsedModel.current = smallVision;
    render(<ContextSizeScreen />);
    expectDeviceSizes();
  });

  it('shows the same sizes before any model is downloaded', () => {
    render(<ContextSizeScreen />);
    expectDeviceSizes();
  });

  it('shows the same sizes before the selected model has ever loaded', () => {
    useModelStore.setState({ downloadedModels: [smallVision] });
    render(<ContextSizeScreen />);
    expectDeviceSizes();
  });

  it('does not change when a model with a smaller limit loads', () => {
    useLLMStore.setState({ model: downloaded });
    rememberModelContextCapacity(downloaded.id, 8192);
    render(<ContextSizeScreen />);
    act(() => {
      rememberModelContextCapacity(smallVision.id, 2048);
      useLLMStore.setState({ model: smallVision });
    });
    expectDeviceSizes();
  });

  it('carries no per-model note on any row', () => {
    rememberModelContextCapacity(smallVision.id, 2048);
    useLLMStore.setState({ model: smallVision });
    render(<ContextSizeScreen />);
    for (const level of ['auto', 'low', 'medium', 'high']) {
      expect(screen.queryByTestId(`context-size-${level}-note`)).toBeNull();
    }
  });

  it('says once that a model with a smaller limit uses its own maximum', () => {
    render(<ContextSizeScreen />);
    expect(
      screen.getByTestId('context-size-model-limit-help')
    ).toHaveTextContent('Models with a smaller limit use their own maximum.');
  });

  it('still says which sizes the phone itself cannot offer', () => {
    mockTotalMemory.mockReturnValue(4 * GB);
    render(<ContextSizeScreen />);
    expect(screen.getByTestId('context-size-high-note')).toHaveTextContent(
      /^High is not available on /
    );
    expect(
      screen.getByTestId('context-size-high').props.accessibilityState.disabled
    ).toBe(true);
  });
});
