import { useShallow } from 'zustand/react/shallow';
import { Model } from '../database/modelRepository';
import { DownloadState, ModelState, useModelStore } from '../store/modelStore';

interface ActiveDownload {
  model: Model;
  progress: number;
}

const activeDownloadsOf = (
  models: Model[],
  downloadStates: Record<string, DownloadState>
): ActiveDownload[] =>
  models.flatMap((model) => {
    const state = downloadStates[model.id];
    return state?.status === ModelState.Downloading
      ? [{ model, progress: state.progress }]
      : [];
  });

const overallProgress = (downloads: ActiveDownload[]) => {
  const totalGB = downloads.reduce(
    (sum, d) => sum + (d.model.modelSize ?? 0),
    0
  );
  if (totalGB === 0) {
    return (
      downloads.reduce((sum, d) => sum + d.progress, 0) /
      Math.max(downloads.length, 1)
    );
  }
  return (
    downloads.reduce(
      (sum, d) => sum + d.progress * (d.model.modelSize ?? 0),
      0
    ) / totalGB
  );
};

export const useActiveDownloadsStep = (steps: number) =>
  useModelStore(
    useShallow((state) => {
      const downloads = activeDownloadsOf(state.models, state.downloadStates);
      return {
        count: downloads.length,
        step: Math.round(overallProgress(downloads) * steps),
      };
    })
  );

export const useActiveDownloadModels = (): Model[] =>
  useModelStore(
    useShallow((state) =>
      activeDownloadsOf(state.models, state.downloadStates).map(
        ({ model }) => model
      )
    )
  );

export const useActiveDownloadsSummary = () =>
  useModelStore(
    useShallow((state) => {
      const downloads = activeDownloadsOf(state.models, state.downloadStates);
      return { count: downloads.length, progress: overallProgress(downloads) };
    })
  );
