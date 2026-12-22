import React, { createRef, type ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';

// ── mocks ─────────────────────────────────────────────────────────────────────

jest.mock('../context/ThemeContext', () => ({
  useTheme: () => ({
    theme: {
      ...require('../styles/colors').lightTheme,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    },
  }),
}));

jest.mock('../store/modelStore', () => ({
  useModelStore: jest.fn(() => ({
    removeModel: jest.fn(),
    removeModelFiles: jest.fn(),
  })),
}));

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));

jest.mock('../utils/startPhantomChat', () => ({
  startPhantomChat: jest.fn(),
}));

const mockDeleteModelFiles = jest.fn();
jest.mock('../hooks/useDeleteModelFiles', () => ({
  useDeleteModelFiles: () => ({
    deleteModelFiles: mockDeleteModelFiles,
    ConfirmElement: null,
  }),
}));

const mockConfirm = jest.fn();
jest.mock('../hooks/useConfirm', () => ({
  useConfirm: () => ({ confirm: mockConfirm, ConfirmElement: null }),
}));

// BottomSheetModal — immediately render children with injected data
jest.mock('@gorhom/bottom-sheet', () => {
  const { forwardRef } = require('react');
  const { View } = require('react-native');
  let injectedData: unknown = null;

  const BottomSheetModal = forwardRef(
    (props: { children?: (sheet: { data: unknown }) => ReactNode }) => {
      if (!props.children || !injectedData) return null;
      return <View>{props.children({ data: injectedData })}</View>;
    }
  );
  // Attach a way for tests to set the data before rendering
  Object.assign(BottomSheetModal, {
    __setData: (data: unknown) => {
      injectedData = data;
    },
  });

  return {
    BottomSheetModal,
    BottomSheetView: ({
      children,
      style,
    }: {
      children: ReactNode;
      style?: StyleProp<ViewStyle>;
    }) => <View style={style}>{children}</View>,
    BottomSheetScrollView: ({
      children,
      contentContainerStyle,
    }: {
      children: ReactNode;
      contentContainerStyle?: StyleProp<ViewStyle>;
    }) => <View style={contentContainerStyle}>{children}</View>,
    BottomSheetBackdrop: () => null,
  };
});

// ── imports ───────────────────────────────────────────────────────────────────

import ModelManagementSheet from '../components/bottomSheets/ModelManagementSheet';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';
import { BottomSheetModal } from '@gorhom/bottom-sheet';
import Toast from 'react-native-toast-message';
import { startPhantomChat } from '../utils/startPhantomChat';
import { router } from 'expo-router';
import type { Model } from '../database/modelRepository';

const mockUseModelStore = useModelStore as unknown as jest.Mock;
const provideStore = (state: object) =>
  mockUseModelStore.mockImplementation((selector: (store: object) => unknown) =>
    selector({ models: [], ...state })
  );
const setSheetData = (
  BottomSheetModal as unknown as { __setData: (data: unknown) => void }
).__setData;

const baseModel = {
  id: 1,
  modelName: 'Test Model',
  source: 'remote' as Model['source'],
  isDownloaded: true,
  modelPath: '',
  tokenizerPath: '',
  tokenizerConfigPath: '',
  thinking: false,
  featured: false,
};

const renderSheet = (model = baseModel) => {
  setSheetData(model);
  return render(<ModelManagementSheet bottomSheetModalRef={createRef()} />);
};

beforeEach(() => {
  provideStore({
    removeModel: jest.fn(),
    removeModelFiles: jest.fn(),
  });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  setSheetData(null);
  jest.restoreAllMocks();
});

// ─── Initial stage ────────────────────────────────────────────────────────────

describe('Initial stage', () => {
  it('shows the family icon without a grey tile', () => {
    renderSheet({ ...baseModel, family: 'Gemma 4' } as typeof baseModel);

    const tile = screen.getByTestId('model-family-tile', {
      includeHiddenElements: true,
    });
    expect(StyleSheet.flatten(tile.props.style).backgroundColor).toBe(
      'transparent'
    );
  });

  it('renders the model name in the header', () => {
    renderSheet();
    expect(screen.getByTestId('model-sheet-name')).toBeTruthy();
    expect(screen.getByText('Test Model')).toBeTruthy();
  });

  it('starts a chat with the model on "Start a chat" press', () => {
    renderSheet();
    fireEvent.press(screen.getByText('Start a chat'));
    expect(startPhantomChat).toHaveBeenCalledWith(
      expect.anything(),
      'dismiss-to',
      expect.objectContaining({ id: baseModel.id })
    );
  });

  it('opens the benchmark inside the models sheet', () => {
    renderSheet();
    fireEvent.press(screen.getByText('Run benchmark'));
    expect(router.push).toHaveBeenCalledWith(
      `/model-hub/benchmark?modelId=${baseModel.id}`
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('opens editing by its full path, from any screen in the models sheet', () => {
    renderSheet({ ...baseModel, source: 'remote' });
    fireEvent.press(screen.getByText('Edit model'));
    expect(router.push).toHaveBeenCalledWith(
      `/edit-remote-model/${baseModel.id}`
    );
  });

  it('does not offer "Start a chat" for models that are not downloaded', () => {
    renderSheet({ ...baseModel, isDownloaded: false });
    expect(screen.queryByText('Start a chat')).toBeNull();
  });

  it('shows "Edit model" for remote models', () => {
    renderSheet({ ...baseModel, source: 'remote' });
    expect(screen.getByText('Edit model')).toBeTruthy();
  });

  it('does not show "Edit model" for built-in models', () => {
    renderSheet({ ...baseModel, source: 'built-in' as const });
    expect(screen.queryByText('Edit model')).toBeNull();
  });

  it('shows "Delete downloaded files" for downloaded remote models', () => {
    renderSheet({ ...baseModel, source: 'remote', isDownloaded: true });
    expect(screen.getByText('Delete downloaded files')).toBeTruthy();
  });

  it('does not show "Delete downloaded files" for local models', () => {
    renderSheet({ ...baseModel, source: 'local' as const, isDownloaded: true });
    expect(screen.queryByText('Delete downloaded files')).toBeNull();
  });

  it('shows "Remove from the app" for non-built-in models', () => {
    renderSheet({ ...baseModel, source: 'remote' });
    expect(screen.getByText('Remove from the app')).toBeTruthy();
  });

  it('does not show "Remove from the app" for built-in models', () => {
    renderSheet({ ...baseModel, source: 'built-in' as const });
    expect(screen.queryByText('Remove from the app')).toBeNull();
  });
});

// ─── Delete files ─────────────────────────────────────────────────────────────

describe('Delete downloaded files', () => {
  it('dismisses the sheet and hands off to the shared delete confirmation', () => {
    const ref = createRef<BottomSheetModal<Model>>();
    const dismiss = jest.fn();
    setSheetData(baseModel);
    render(<ModelManagementSheet bottomSheetModalRef={ref} />);
    Object.assign(ref, {
      current: { dismiss } as unknown as BottomSheetModal<Model>,
    });

    fireEvent.press(screen.getByText('Delete downloaded files'));

    expect(dismiss).toHaveBeenCalled();
    expect(mockDeleteModelFiles).toHaveBeenCalledWith(baseModel);
  });
});

describe('Choosing the bigger model', () => {
  const connected = (id: number, modelName: string) => ({
    ...baseModel,
    id,
    modelName,
    source: 'local' as Model['source'],
    modelPath: `hosted:http://10.0.0.${id}:11434/v1`,
  });
  const older = connected(2, 'Older model');
  const newer = connected(5, 'Newer model');

  afterEach(() => {
    useSettingsStore.setState({ chosenBiggerModelId: null });
  });

  it('lets a connected model that is not the bigger one take over', () => {
    provideStore({ removeModel: jest.fn(), models: [older, newer] });
    renderSheet(older);

    fireEvent.press(screen.getByText('Use as the bigger model'));

    expect(useSettingsStore.getState().chosenBiggerModelId).toBe(older.id);
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({
        text1: 'Hard questions now go to Older model',
      })
    );
  });

  it('does not offer the choice on the model that already is the bigger one', () => {
    provideStore({ removeModel: jest.fn(), models: [older, newer] });
    renderSheet(newer);

    expect(screen.queryByText('Use as the bigger model')).toBeNull();
  });

  it('does not offer the choice on a model that runs on the phone', () => {
    provideStore({ removeModel: jest.fn(), models: [baseModel, newer] });
    renderSheet();

    expect(screen.queryByText('Use as the bigger model')).toBeNull();
  });
});

// ─── Remove from the app ──────────────────────────────────────────────────────

describe('Remove from the app', () => {
  it('removes the model and shows a toast once confirmed', async () => {
    const removeModel = jest.fn().mockResolvedValue(undefined);
    provideStore({ removeModel });
    mockConfirm.mockResolvedValue(true);
    renderSheet();

    fireEvent.press(screen.getByText('Remove from the app'));

    await waitFor(() => expect(removeModel).toHaveBeenCalledWith(baseModel.id));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: 'Remove' })
    );
    expect(Toast.show).toHaveBeenCalledWith(
      expect.objectContaining({ text1: expect.stringContaining('Test Model') })
    );
  });

  it('says nothing about files on the device when the model runs elsewhere', async () => {
    provideStore({ removeModel: jest.fn().mockResolvedValue(undefined) });
    mockConfirm.mockResolvedValue(false);
    renderSheet({
      ...baseModel,
      source: 'local',
      modelPath: 'hosted:http://10.0.0.2:11434/v1',
    });

    expect(screen.getByText(/Runs outside this phone/)).toBeTruthy();
    fireEvent.press(screen.getByText('Remove from the app'));

    await waitFor(() =>
      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining(
            'Nothing changes on the computer or service'
          ),
        })
      )
    );
  });

  it('keeps the model when the confirmation is cancelled', async () => {
    const removeModel = jest.fn();
    provideStore({ removeModel });
    mockConfirm.mockResolvedValue(false);
    renderSheet();

    fireEvent.press(screen.getByText('Remove from the app'));

    await waitFor(() => expect(mockConfirm).toHaveBeenCalled());
    expect(removeModel).not.toHaveBeenCalled();
  });
});
