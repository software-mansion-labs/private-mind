import { useEffect, useState } from 'react';
import { READ_ALOUD_PLAYBACK_POLL_MS } from '../../../constants/read-aloud';

export const usePlaybackFraction = (
  followsPlayback: boolean,
  visible: boolean,
  getPlaybackFraction: () => number
): number => {
  const [playbackFraction, setPlaybackFraction] = useState(0);

  useEffect(() => {
    if (!followsPlayback) setPlaybackFraction(0);
    if (!visible || !followsPlayback) return;
    const poll = () => setPlaybackFraction(getPlaybackFraction());
    poll();
    const timer = setInterval(poll, READ_ALOUD_PLAYBACK_POLL_MS);
    return () => clearInterval(timer);
  }, [visible, followsPlayback, getPlaybackFraction]);

  return playbackFraction;
};
