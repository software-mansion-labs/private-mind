import React from 'react';
import { render, act } from '@testing-library/react-native';

const mockStores: Array<{ load: jest.Mock; unload: jest.Mock }> = [];
const mockMarkReady = jest.fn();
const mockSetStatus = jest.fn();
const mockMigrate = jest.fn();
const mockIsDownloaded = jest.fn();
let mockReleaseFirstScreen: () => void = () => {};

jest.mock('@react-native-rag/op-sqlite', () => ({
  OPSQLiteVectorStore: jest.fn().mockImplementation(() => {
    const store = {
      db: {},
      load: jest.fn().mockResolvedValue(undefined),
      unload: jest.fn().mockResolvedValue(undefined),
    };
    mockStores.push(store);
    return store;
  }),
}));
jest.mock('expo-sqlite', () => {
  const db = {};
  return { useSQLiteContext: () => db };
});
jest.mock('../utils/embeddingModelMigration', () => ({
  migrateEmbeddingModelIfNeeded: (...args: unknown[]) => mockMigrate(...args),
}));
jest.mock('../database/keywordIndex', () => ({
  ensureKeywordIndex: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../utils/embeddingModel', () => ({
  isEmbeddingModelDownloaded: () => mockIsDownloaded(),
}));
jest.mock('../utils/lfmEmbeddings', () => ({
  LFMEmbeddings: jest.fn().mockImplementation(() => ({
    unload: jest.fn().mockResolvedValue(undefined),
  })),
}));
jest.mock('../store/embeddingModelStore', () => ({
  useEmbeddingModelStore: {
    getState: () => ({
      setProgress: jest.fn(),
      markReady: mockMarkReady,
      setStatus: mockSetStatus,
    }),
  },
}));
jest.mock('../utils/splashState', () => ({
  firstScreenDrawn: () =>
    new Promise<void>((resolve) => {
      mockReleaseFirstScreen = resolve;
    }),
}));

import { VectorStoreProvider } from '../context/VectorStoreContext';

const settle = async () => {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
};

const showFirstScreen = async () => {
  await act(async () => {
    mockReleaseFirstScreen();
  });
  await settle();
};

const renderProvider = () =>
  render(<VectorStoreProvider>{null}</VectorStoreProvider>);

beforeEach(() => {
  jest.clearAllMocks();
  mockStores.length = 0;
  mockReleaseFirstScreen = () => {};
  mockMigrate.mockResolvedValue(undefined);
  mockIsDownloaded.mockResolvedValue(true);
});

afterEach(async () => {
  await showFirstScreen();
});

describe('loading the embedding model at app start', () => {
  it('waits until the first screen is drawn', async () => {
    renderProvider();
    await settle();

    expect(mockMigrate).toHaveBeenCalledTimes(1);
    expect(mockStores[0].load).not.toHaveBeenCalled();
    expect(mockMarkReady).not.toHaveBeenCalled();
  });

  it('happens right after the first screen is drawn', async () => {
    renderProvider();
    await settle();
    await showFirstScreen();

    expect(mockStores[0].load).toHaveBeenCalledTimes(1);
    expect(mockMarkReady).toHaveBeenCalledTimes(1);
  });

  it('does not wait to report an embedding model that is not downloaded', async () => {
    mockIsDownloaded.mockResolvedValue(false);

    renderProvider();
    await settle();

    expect(mockSetStatus).toHaveBeenCalledWith('not_downloaded');
    expect(mockStores[0].load).not.toHaveBeenCalled();
  });

  it('is dropped when the provider unmounts before the first screen', async () => {
    const { unmount } = renderProvider();
    await settle();
    unmount();
    await showFirstScreen();

    expect(mockStores[0].load).not.toHaveBeenCalled();
    expect(mockMarkReady).not.toHaveBeenCalled();
    expect(mockStores[0].unload).toHaveBeenCalledTimes(1);
  });
});
