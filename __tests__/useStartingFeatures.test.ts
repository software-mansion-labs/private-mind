import { act, renderHook } from '@testing-library/react-native';
import { getLocales } from 'expo-localization';
import {
  STARTING_FEATURE_KEYS,
  useStartingFeatures,
} from '../hooks/useStartingFeatures';
import { useReadAloudStore } from '../store/readAloudStore';
import { useSettingsStore } from '../store/settingsStore';
import { useReadAloudVoicesLanguageStore } from '../store/readAloudVoicesLanguageStore';
import { isReadAloudModelDownloaded } from '../utils/read-aloud/readAloudModelFiles';

jest.mock('../context/VectorStoreContext', () => ({
  useVectorStore: () => ({ vectorStore: null, embeddings: null }),
}));

jest.mock('../store/embeddingModelStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useEmbeddingModelStore: create(() => ({
      status: 'idle',
      progress: 0,
      cancelDownload: jest.fn(async () => {}),
    })),
  };
});

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: () => ({}) },
}));

jest.mock('../store/sttStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useSTTStore: create(() => ({
      isReady: false,
      isFetchingFiles: false,
      filesProgress: 0,
      cancelFetchFiles: jest.fn(async () => {}),
    })),
  };
});

jest.mock('../utils/sttModelFiles', () => ({
  whisperDownloadSizeBytes: () => 80_000_000,
  isWhisperDownloaded: jest.fn(async () => false),
}));

jest.mock('../utils/read-aloud/readAloudModelFiles', () => ({
  isReadAloudModelDownloaded: jest.fn(async () => false),
  readAloudDownloadBytes: () => 438_000_000,
}));

jest.mock('../store/readAloudStore', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useReadAloudStore: create(() => ({
      voiceDownload: null,
      downloadVoice: jest.fn(async () => true),
      cancelVoiceDownload: jest.fn(async () => {}),
    })),
  };
});

let mockReadAloudSupported = true;

jest.mock('../hooks/read-aloud/useReadAloudSupported', () => ({
  useReadAloudSupported: () => mockReadAloudSupported,
}));

const phoneBeforeTests = getLocales();

const phoneIn = (languageCode: string) =>
  jest
    .mocked(getLocales)
    .mockReturnValue([
      { ...phoneBeforeTests[0]!, languageCode, languageTag: languageCode },
    ]);

const readAloudOf = (result: {
  current: ReturnType<typeof useStartingFeatures>;
}) => result.current.features.find((feature) => feature.key === 'readAloud');

const readAloudActions = () => useReadAloudStore.getState();

const renderFeatures = async () => {
  const rendered = renderHook(() => useStartingFeatures());
  await act(async () => {});
  return rendered;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockReadAloudSupported = true;
  jest.mocked(getLocales).mockReturnValue(phoneBeforeTests);
  jest.mocked(isReadAloudModelDownloaded).mockResolvedValue(false);
  useSettingsStore.setState({ readAloudVoices: {} });
  useReadAloudStore.setState({ voiceDownload: null });
  useReadAloudVoicesLanguageStore.setState({ language: 'en' });
});

describe('the read-aloud voice among the starting features', () => {
  it('is offered and ticked like the other features, with the size of its download', async () => {
    const { result } = await renderFeatures();

    expect(STARTING_FEATURE_KEYS).toContain('readAloud');
    expect(readAloudOf(result)).toMatchObject({
      name: 'Read aloud',
      sizeGb: 0.438,
      status: 'available',
    });
  });

  it('is left out on a phone that does not offer read aloud', async () => {
    mockReadAloudSupported = false;
    const { result } = await renderFeatures();

    expect(readAloudOf(result)).toBeUndefined();
    expect(result.current.features.map((feature) => feature.key)).toEqual([
      'documents',
      'dictation',
    ]);
  });

  it('downloads the voice of the chosen read-aloud language', async () => {
    useReadAloudVoicesLanguageStore.setState({ language: 'pl' });
    const { result } = await renderFeatures();

    await act(async () => {
      await result.current.download('readAloud');
    });

    expect(readAloudActions().downloadVoice).toHaveBeenCalledWith(
      'pl_male_standard'
    );
  });

  it('keeps the chosen read-aloud language over the phone language', async () => {
    phoneIn('pl');
    const { result } = await renderFeatures();

    await act(async () => {
      await result.current.download('readAloud');
    });

    expect(readAloudActions().downloadVoice).toHaveBeenCalledWith(
      'en_female_narrator'
    );
  });

  it('shows a download started for any language, since it brings every voice', async () => {
    const { result } = await renderFeatures();

    act(() =>
      useReadAloudStore.setState({
        voiceDownload: { voice: 'de_female_standard', progress: 0.3 },
      })
    );
    expect(readAloudOf(result)).toMatchObject({
      status: 'downloading',
      progress: 0.3,
    });
  });

  it('stays downloaded when another language is chosen', async () => {
    jest.mocked(isReadAloudModelDownloaded).mockResolvedValue(true);
    const { result } = await renderFeatures();

    await act(async () => {
      useReadAloudVoicesLanguageStore.setState({ language: 'pl' });
    });

    expect(readAloudOf(result)?.status).toBe('downloaded');
    expect(isReadAloudModelDownloaded).toHaveBeenCalledTimes(1);
  });

  it('counts as downloaded once its files are on the phone', async () => {
    jest.mocked(isReadAloudModelDownloaded).mockResolvedValue(true);
    const { result } = await renderFeatures();

    expect(readAloudOf(result)).toMatchObject({
      status: 'downloaded',
      progress: 1,
    });
  });

  it('counts as downloaded after a finished download', async () => {
    const { result } = await renderFeatures();

    await act(async () => {
      await result.current.download('readAloud');
    });

    expect(readAloudOf(result)?.status).toBe('downloaded');
  });

  it('cancels the voice download', async () => {
    const { result } = await renderFeatures();

    await act(async () => {
      await result.current.cancel('readAloud');
    });

    expect(readAloudActions().cancelVoiceDownload).toHaveBeenCalled();
  });
});
