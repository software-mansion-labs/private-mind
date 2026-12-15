import {
  useModelStore,
  ModelState,
  pauseDownloadsForBackground,
  pauseModelDownloadsWhile,
  resumeDownloadsAfterBackground,
  resetDownloadAttempts,
} from '../store/modelStore';
import { ExpoResourceFetcher } from 'react-native-executorch-expo-resource-fetcher';
import * as modelRepository from '../database/modelRepository';
import Toast from 'react-native-toast-message';
import { Platform } from 'react-native';
import {
  installFakeResourceFetcher,
  flushMicrotasks,
  type FakeResourceFetcher,
} from './support/resourceFetcherFake';

jest.mock('../database/modelRepository');

const model = {
  id: 1,
  modelName: 'Test Model',
  source: 'remote' as const,
  isDownloaded: false,
  modelPath: 'https://example.com/model.pte',
  tokenizerPath: 'https://example.com/tokenizer.json',
  tokenizerConfigPath: 'https://example.com/tokenizer_config.json',
};

let fetcher: FakeResourceFetcher;

const ORIGINAL_OS = Platform.OS;
const setPlatform = (os: string) => {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
};

const status = () =>
  useModelStore.getState().downloadStates[model.id]?.status ??
  ModelState.NotStarted;

const download = () => useModelStore.getState().downloadModel(model);
const cancel = () => useModelStore.getState().cancelDownload(model);

const settleWhileReleasing = async (work: Promise<unknown>) => {
  let settled = false;
  const finished = work.finally(() => {
    settled = true;
  });

  for (let attempt = 0; attempt < 200 && !settled; attempt++) {
    await fetcher.releaseSizeLookups();
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  await finished;
};

const failureToast = expect.objectContaining({
  text1: expect.stringMatching(/could not be downloaded|interrupted/),
});

beforeEach(() => {
  useModelStore.setState({
    db: {} as never,
    models: [],
    downloadedModels: [],
    downloadStates: {},
  });
  resetDownloadAttempts();
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  (modelRepository.getAllModels as jest.Mock).mockResolvedValue([]);
  (modelRepository.updateModelDownloaded as jest.Mock).mockResolvedValue(
    undefined
  );
  fetcher = installFakeResourceFetcher();
});

afterEach(() => {
  setPlatform(ORIGINAL_OS);
  jest.restoreAllMocks();
});

describe('cancelling before the fetcher has registered the download', () => {
  it('still stops the download once it registers', async () => {
    const started = download();
    await flushMicrotasks();
    expect(fetcher.awaitingSizeLookup()).toBe(1);

    const cancelling = cancel();
    expect(status()).toBe(ModelState.NotStarted);

    await fetcher.releaseSizeLookups();
    await cancelling;

    expect(fetcher.activeSources()).toEqual([]);
    expect(status()).toBe(ModelState.NotStarted);
    await started;
  });

  it('does not announce a failure the user asked for', async () => {
    const started = download();
    await flushMicrotasks();

    const cancelling = cancel();
    await fetcher.releaseSizeLookups();
    await cancelling;
    await flushMicrotasks();

    expect(Toast.show).not.toHaveBeenCalledWith(failureToast);
    await started;
  });
});

describe('downloading again while the previous download is being cancelled', () => {
  it('waits for the cancelled download instead of colliding with it', async () => {
    const first = download();
    await flushMicrotasks();

    const cancelling = cancel();
    const second = download();

    await fetcher.releaseSizeLookups();
    await cancelling;
    await flushMicrotasks();
    await fetcher.releaseSizeLookups();
    await flushMicrotasks();

    expect(Toast.show).not.toHaveBeenCalledWith(failureToast);
    expect(status()).toBe(ModelState.Downloading);
    expect(fetcher.activeSources()).toHaveLength(1);

    await fetcher.finishEverything();
    await Promise.all([first, second]);
  });
});

describe('a burst of download and cancel taps', () => {
  it('leaves the card and the fetcher agreeing on not started', async () => {
    const taps: Promise<void>[] = [];

    for (let tap = 0; tap < 4; tap++) {
      taps.push(download());
      await flushMicrotasks();
      taps.push(cancel());
      await flushMicrotasks();
      await fetcher.releaseSizeLookups();
    }

    await settleWhileReleasing(Promise.all(taps));

    expect(status()).toBe(ModelState.NotStarted);
    expect(fetcher.activeSources()).toEqual([]);
  });
});

describe('a download while the app is in the background (UW-22)', () => {
  const downloadUnderway = async () => {
    const started = download();
    await flushMicrotasks();
    await fetcher.releaseSizeLookups();
    return { started };
  };

  it('is paused when the app leaves, so Android cannot cut it, and resumed on return', async () => {
    const { started } = await downloadUnderway();

    await pauseDownloadsForBackground();
    expect(ExpoResourceFetcher.pauseFetching).toHaveBeenCalledWith(
      model.modelPath
    );
    expect(status()).toBe(ModelState.Downloading);

    await resumeDownloadsAfterBackground();
    expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledWith(
      model.modelPath
    );

    await fetcher.finishEverything();
    await started;
    expect(status()).toBe(ModelState.Downloaded);
  });

  it('stays stopped when the user cancelled it while it was paused', async () => {
    const { started } = await downloadUnderway();
    await pauseDownloadsForBackground();

    await cancel();
    await resumeDownloadsAfterBackground();

    expect(ExpoResourceFetcher.resumeFetching).not.toHaveBeenCalled();
    await started;
  });

  it('still resumes when the app comes back before the pause has landed', async () => {
    const { started } = await downloadUnderway();
    let pauseLands = () => {};
    (ExpoResourceFetcher.pauseFetching as jest.Mock).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          pauseLands = resolve;
        })
    );

    const pausing = pauseDownloadsForBackground();
    const resuming = resumeDownloadsAfterBackground();
    await flushMicrotasks();
    pauseLands();
    await pausing;
    await resuming;

    expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledTimes(1);
    await fetcher.finishEverything();
    await started;
  });
});

describe('a download on Android while the app is in the background', () => {
  beforeEach(() => setPlatform('android'));

  it('is still paused when the app leaves and resumed on return', async () => {
    const started = download();
    await flushMicrotasks();
    await fetcher.releaseSizeLookups();

    await pauseDownloadsForBackground();
    expect(ExpoResourceFetcher.pauseFetching).toHaveBeenCalledWith(
      model.modelPath
    );

    await resumeDownloadsAfterBackground();
    expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledWith(
      model.modelPath
    );

    await fetcher.finishEverything();
    await started;
    expect(status()).toBe(ModelState.Downloaded);
  });
});

describe.each(['ios', 'android'] as const)(
  'a download on %s while something more urgent needs the connection',
  (platform) => {
    beforeEach(() => setPlatform(platform));

    const downloadUnderway = async () => {
      const started = download();
      await flushMicrotasks();
      await fetcher.releaseSizeLookups();
      return { started };
    };

    it('is paused while the urgent work runs and resumed right after', async () => {
      const { started } = await downloadUnderway();
      const order: string[] = [];
      (ExpoResourceFetcher.pauseFetching as jest.Mock).mockImplementationOnce(
        async () => {
          order.push('paused');
        }
      );
      (ExpoResourceFetcher.resumeFetching as jest.Mock).mockImplementationOnce(
        async () => {
          order.push('resumed');
        }
      );

      const result = await pauseModelDownloadsWhile(async () => {
        order.push('work');
        return 'loaded';
      });

      expect(result).toBe('loaded');
      expect(order).toEqual(['paused', 'work', 'resumed']);
      expect(status()).toBe(ModelState.Downloading);

      await fetcher.finishEverything();
      await started;
      expect(status()).toBe(ModelState.Downloaded);
    });

    it('resumes the download even when the urgent work fails', async () => {
      const { started } = await downloadUnderway();

      await expect(
        pauseModelDownloadsWhile(async () => {
          throw new Error('no model');
        })
      ).rejects.toThrow('no model');

      expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledWith(
        model.modelPath
      );
      await fetcher.finishEverything();
      await started;
    });

    it('leaves a download alone that the background pause already holds', async () => {
      const { started } = await downloadUnderway();
      await pauseDownloadsForBackground();
      (ExpoResourceFetcher.pauseFetching as jest.Mock).mockClear();

      await pauseModelDownloadsWhile(async () => 'loaded');

      expect(ExpoResourceFetcher.pauseFetching).not.toHaveBeenCalled();
      expect(ExpoResourceFetcher.resumeFetching).not.toHaveBeenCalled();

      await resumeDownloadsAfterBackground();
      await fetcher.finishEverything();
      await started;
    });

    it('does not touch a download the user cancelled', async () => {
      const { started } = await downloadUnderway();
      await cancel();

      await pauseModelDownloadsWhile(async () => 'loaded');

      expect(ExpoResourceFetcher.resumeFetching).not.toHaveBeenCalled();
      await started;
    });

    it('holds a download that starts during the urgent work until the work ends', async () => {
      let finishWork!: () => void;
      const working = pauseModelDownloadsWhile(
        () =>
          new Promise<void>((resolve) => {
            finishWork = resolve;
          })
      );
      await flushMicrotasks();

      const started = download();
      await flushMicrotasks();
      await fetcher.releaseSizeLookups();
      await flushMicrotasks();
      expect(fetcher.activeSources()).not.toContain(model.modelPath);

      finishWork();
      await working;
      await flushMicrotasks();
      await fetcher.releaseSizeLookups();
      await flushMicrotasks();
      expect(fetcher.activeSources()).toContain(model.modelPath);
      expect(ExpoResourceFetcher.pauseFetching).not.toHaveBeenCalled();

      await fetcher.finishEverything();
      await started;
      expect(status()).toBe(ModelState.Downloaded);
    });

    it('keeps the download paused until the last of two overlapping urgent jobs ends', async () => {
      const { started } = await downloadUnderway();
      let finishDictation!: () => void;
      let finishSearch!: () => void;
      const dictation = pauseModelDownloadsWhile(
        () =>
          new Promise<void>((resolve) => {
            finishDictation = resolve;
          })
      );
      const search = pauseModelDownloadsWhile(
        () =>
          new Promise<void>((resolve) => {
            finishSearch = resolve;
          })
      );
      await flushMicrotasks();

      finishDictation();
      await dictation;
      expect(ExpoResourceFetcher.resumeFetching).not.toHaveBeenCalled();

      finishSearch();
      await search;
      expect(ExpoResourceFetcher.resumeFetching).toHaveBeenCalledTimes(1);

      await fetcher.finishEverything();
      await started;
      expect(status()).toBe(ModelState.Downloaded);
    });
  }
);

describe('removing a model while it downloads', () => {
  const successToast = {
    type: 'defaultToast',
    text1: `${model.modelName} has been successfully downloaded`,
  };

  it('stops the download instead of letting it finish into a deleted row', async () => {
    useModelStore.setState({ models: [model] });
    (modelRepository.removeModelFiles as jest.Mock).mockResolvedValue(
      undefined
    );
    const started = download();
    await flushMicrotasks();
    await fetcher.releaseSizeLookups();
    await flushMicrotasks();
    expect(fetcher.activeSources()).toHaveLength(1);

    await settleWhileReleasing(useModelStore.getState().removeModel(model.id));
    await settleWhileReleasing(started);

    expect(fetcher.activeSources()).toEqual([]);
    expect(modelRepository.updateModelDownloaded).not.toHaveBeenCalledWith(
      expect.anything(),
      model.id,
      1
    );
    expect(Toast.show).not.toHaveBeenCalledWith(successToast);
  });
});
