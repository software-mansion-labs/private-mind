import { renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useLeaveWhenNoModelsLeft } from '../hooks/useLeaveWhenNoModelsLeft';
import { useModelStore } from '../store/modelStore';
import type { Model } from '../database/modelRepository';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn() },
  useFocusEffect: (effect: () => void) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

let mockDrawerStatus: 'open' | 'closed' = 'closed';
jest.mock('expo-router/drawer', () => ({
  useDrawerStatus: () => mockDrawerStatus,
}));

const PHANTOM_MODEL_ID = 7;
const someModel = { id: PHANTOM_MODEL_ID, isDownloaded: true } as Model;

beforeEach(() => {
  jest.clearAllMocks();
  mockDrawerStatus = 'closed';
  useModelStore.setState({ downloadedModels: [] });
});

describe('leaving a new chat once no models are left', () => {
  it('goes to the welcome screen', () => {
    renderHook(() => useLeaveWhenNoModelsLeft(PHANTOM_MODEL_ID));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('waits while the drawer is open, then goes once it closes', () => {
    mockDrawerStatus = 'open';
    const { rerender } = renderHook(() =>
      useLeaveWhenNoModelsLeft(PHANTOM_MODEL_ID)
    );
    expect(router.replace).not.toHaveBeenCalled();

    mockDrawerStatus = 'closed';
    rerender({});

    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('stays while a model is still downloaded', () => {
    useModelStore.setState({ downloadedModels: [someModel] });
    renderHook(() => useLeaveWhenNoModelsLeft(PHANTOM_MODEL_ID));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('stays on a new chat still waiting for its first model', () => {
    renderHook(() => useLeaveWhenNoModelsLeft(undefined));
    expect(router.replace).not.toHaveBeenCalled();
  });
});
