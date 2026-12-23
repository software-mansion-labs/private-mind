import { router } from 'expo-router';
import { startPhantomChat } from '../utils/startPhantomChat';
import { useChatStore } from '../store/chatStore';
import { useLLMStore } from '../store/llmStore';
import { useModelStore } from '../store/modelStore';
import { getNextChatId } from '../database/chatRepository';
import { getLastUsedModelId } from '../utils/lastUsedModel';
import type { Model } from '../database/modelRepository';
import { CHAT_ENTRY_ACTION } from '../constants/chat-route-params';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), dismissTo: jest.fn() },
}));

jest.mock('../database/chatRepository', () => ({
  getNextChatId: jest.fn(),
}));

jest.mock('../utils/lastUsedModel', () => ({
  getLastUsedModelId: jest.fn(),
  setLastUsedModelId: jest.fn(),
}));

jest.mock('../store/chatStore', () => ({
  useChatStore: { getState: jest.fn() },
}));

jest.mock('../store/llmStore', () => ({
  useLLMStore: { getState: jest.fn() },
}));

jest.mock('../store/modelStore', () => ({
  useModelStore: { getState: jest.fn() },
}));

const model: Model = { id: 7 } as Model;

describe('startPhantomChat', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();

    (useModelStore.getState as jest.Mock).mockReturnValue({
      downloadedModels: [model],
    });
    (getNextChatId as jest.Mock).mockResolvedValue(42);
    (getLastUsedModelId as jest.Mock).mockResolvedValue(7);
    (useChatStore.getState as jest.Mock).mockReturnValue({
      initPhantomChat: jest.fn().mockResolvedValue(undefined),
      phantomChat: { id: 42 },
    });
    (useLLMStore.getState as jest.Mock).mockReturnValue({
      setActiveChatId: jest.fn().mockResolvedValue(undefined),
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('replaces at once when asked to, without waiting for the navigation to settle', async () => {
    await startPhantomChat({} as never, 'replace-immediately');

    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7' },
    });
  });

  it('drops an immediate replace once its phantom chat is no longer the current one', async () => {
    (useChatStore.getState as jest.Mock).mockReturnValue({
      initPhantomChat: jest.fn().mockResolvedValue(undefined),
      phantomChat: { id: 99 },
    });

    await startPhantomChat({} as never, 'replace-immediately');

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits briefly before a replace navigation', async () => {
    const promise = startPhantomChat({} as never, 'replace');
    await jest.advanceTimersByTimeAsync(0);
    expect(router.replace).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(50);
    await promise;

    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7' },
    });
  });

  it('clears the active chat before navigating', async () => {
    const setActiveChatId = jest.fn().mockResolvedValue(undefined);
    (useLLMStore.getState as jest.Mock).mockReturnValue({ setActiveChatId });

    const promise = startPhantomChat({} as never, 'replace');
    await jest.advanceTimersByTimeAsync(50);
    await promise;

    expect(setActiveChatId).toHaveBeenCalledWith(null);
    expect(setActiveChatId.mock.invocationCallOrder[0]).toBeLessThan(
      (router.replace as jest.Mock).mock.invocationCallOrder[0]
    );
  });

  it('drops the pending navigation when another phantom chat is started first', async () => {
    const first = startPhantomChat({} as never, 'replace');
    await jest.advanceTimersByTimeAsync(0);
    const second = startPhantomChat({} as never, 'replace');
    await jest.advanceTimersByTimeAsync(50);
    await Promise.all([first, second]);

    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('does not navigate when the phantom chat it created is gone by the time the timer fires', async () => {
    const promise = startPhantomChat({} as never, 'replace');
    await jest.advanceTimersByTimeAsync(0);
    (useChatStore.getState as jest.Mock).mockReturnValue({
      initPhantomChat: jest.fn().mockResolvedValue(undefined),
      phantomChat: { id: 99 },
    });
    await jest.advanceTimersByTimeAsync(50);
    await promise;

    expect(router.replace).not.toHaveBeenCalled();
  });

  it('closes the screens above the drawer on the way to the new chat', async () => {
    await startPhantomChat({} as never, 'dismiss-to');

    expect(router.dismissTo).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7' },
    });
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('does not delay a push navigation', async () => {
    await startPhantomChat({} as never, 'push');

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7' },
    });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('asks the new chat to open the model list when told to', async () => {
    await startPhantomChat(
      {} as never,
      'push',
      undefined,
      CHAT_ENTRY_ACTION.PickModel
    );

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7', entryAction: 'pick-model' },
    });
  });

  it('hands the new chat a question asked through a shortcut', async () => {
    await startPhantomChat(
      {} as never,
      'push',
      undefined,
      undefined,
      'Jaka jest stolica Peru?'
    );

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/chat/42',
      params: { modelId: '7', draft: 'Jaka jest stolica Peru?' },
    });
  });
});
