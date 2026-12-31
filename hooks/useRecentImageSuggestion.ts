import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  freshFor,
  isFresh,
  turnDownRecentImage,
  wasTurnedDown,
  type RecentImage,
} from '../utils/recentImage';
import { findRecentImages } from '../utils/recentImageSource';

export const useRecentImageSuggestion = (enabled: boolean) => {
  const [found, setFound] = useState<RecentImage | null>(null);
  const latestLook = useRef(0);

  const look = useCallback(async () => {
    const lookId = latestLook.current + 1;
    latestLook.current = lookId;
    const now = Date.now();
    const images = await findRecentImages(now);
    if (latestLook.current !== lookId) return;
    setFound(
      images.find(
        (image) => isFresh(image, now) && !wasTurnedDown(image, now)
      ) ?? null
    );
  }, []);

  useEffect(() => {
    if (!enabled) return;
    look();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') look();
    });
    return () => subscription.remove();
  }, [enabled, look]);

  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(
      () => setFound(null),
      Math.max(freshFor(found, Date.now()), 0)
    );
    return () => clearTimeout(timer);
  }, [found]);

  const turnDown = useCallback(() => {
    setFound((current) => {
      if (current) turnDownRecentImage(current, Date.now());
      return null;
    });
  }, []);

  return { suggestion: enabled ? found : null, turnDown };
};
