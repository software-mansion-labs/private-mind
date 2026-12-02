import { useCallback, useEffect, useRef, useState } from 'react';
import { readAloudDiskBytes } from '../../utils/read-aloud/readAloudModelFiles';

export const useReadAloudDiskUsage = (refreshKey: unknown) => {
  const [bytes, setBytes] = useState(0);
  const latestRequest = useRef(0);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    latestRequest.current += 1;
    const request = latestRequest.current;
    const measured = await readAloudDiskBytes();
    if (!mounted.current || request !== latestRequest.current) return;
    setBytes(measured);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, refreshKey]);

  return { bytes, refresh };
};
