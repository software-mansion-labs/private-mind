import { checkDownloadedModelFile } from './modelFileIntegrity';
import { ModelFileFetcher } from './modelFileFetcher';

export const DAMAGED_DOWNLOAD_REFETCHES = 1;

export class DamagedDownloadError extends Error {
  constructor(source: string) {
    super(`The downloaded file does not match the published one: ${source}`);
    this.name = 'DamagedDownloadError';
  }
}

export const fetchRefetchingDamaged = async <Fetched>(
  fetchFiles: () => Promise<Fetched | null>,
  weightsSource: string
): Promise<Fetched | null> => {
  for (let refetches = 0; ; refetches += 1) {
    const fetched = await fetchFiles();
    if (fetched === null) return null;
    if ((await checkDownloadedModelFile(weightsSource)) !== 'damaged') {
      return fetched;
    }
    await ModelFileFetcher.deleteResources(weightsSource);
    if (refetches >= DAMAGED_DOWNLOAD_REFETCHES) {
      throw new DamagedDownloadError(weightsSource);
    }
  }
};
