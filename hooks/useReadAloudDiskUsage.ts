import { useCallback, useEffect, useState } from 'react';
import { readAloudDiskBytes } from '../utils/readAloudModelFiles';

export const useReadAloudDiskUsage = (refreshKey: unknown) => {
  const [bytes, setBytes] = useState(0);

  const refresh = useCallback(async () => {
    setBytes(await readAloudDiskBytes());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, refreshKey]);

  return { bytes, refresh };
};
