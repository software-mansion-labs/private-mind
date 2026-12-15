import { act, renderHook } from '@testing-library/react-native';
import { ModelState, useModelStore } from '../store/modelStore';
import {
  useActiveDownloadModels,
  useActiveDownloadsSummary,
} from '../hooks/useActiveDownloads';

const small = { id: 1, modelName: 'Small', modelSize: 1 };
const large = { id: 2, modelName: 'Large', modelSize: 3 };
const idle = { id: 3, modelName: 'Idle', modelSize: 2 };

const setDownloadStates = (
  states: Record<number, { progress: number; status: ModelState }>
) => act(() => useModelStore.setState({ downloadStates: states }));

beforeEach(() => {
  useModelStore.setState({
    models: [small, large, idle] as never,
    downloadStates: {},
  });
});

describe('useActiveDownloadModels', () => {
  it('lists the models being downloaded', () => {
    const { result } = renderHook(() => useActiveDownloadModels());

    setDownloadStates({
      1: { progress: 0.2, status: ModelState.Downloading },
      2: { progress: 0.5, status: ModelState.Downloading },
      3: { progress: 1, status: ModelState.Downloaded },
    });

    expect(result.current.map((model) => model.id)).toEqual([1, 2]);
  });

  it('does not re-render when only progress moves', () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      return useActiveDownloadModels();
    });
    setDownloadStates({ 1: { progress: 0.2, status: ModelState.Downloading } });
    const rendersAfterStart = renders;

    setDownloadStates({ 1: { progress: 0.4, status: ModelState.Downloading } });
    setDownloadStates({ 1: { progress: 0.6, status: ModelState.Downloading } });

    expect(renders).toBe(rendersAfterStart);
  });

  it('re-renders when a download stops', () => {
    const { result } = renderHook(() => useActiveDownloadModels());
    setDownloadStates({ 1: { progress: 0.2, status: ModelState.Downloading } });

    setDownloadStates({ 1: { progress: 0, status: ModelState.NotStarted } });

    expect(result.current).toEqual([]);
  });
});

describe('useActiveDownloadsSummary', () => {
  it('weights the combined progress by model size', () => {
    const { result } = renderHook(() => useActiveDownloadsSummary());

    setDownloadStates({
      1: { progress: 1, status: ModelState.Downloading },
      2: { progress: 0, status: ModelState.Downloading },
    });

    expect(result.current).toEqual({ count: 2, progress: 0.25 });
  });

  it('reports nothing when no download runs', () => {
    const { result } = renderHook(() => useActiveDownloadsSummary());

    expect(result.current).toEqual({ count: 0, progress: 0 });
  });
});
