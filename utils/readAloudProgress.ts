import { PLAYBACK_FRACTION_CAP_BEFORE_END } from '../constants/read-aloud';

export interface PlaybackFractionInput {
  elapsed: number;
  estimatedSeconds: number | null;
  producedSeconds: number;
  complete: boolean;
  previous: number;
}

export const playbackFractionOf = ({
  elapsed,
  estimatedSeconds,
  producedSeconds,
  complete,
  previous,
}: PlaybackFractionInput): number => {
  const total = complete
    ? producedSeconds
    : (estimatedSeconds ?? producedSeconds);
  if (total <= 0) return previous;
  const ceiling = complete ? 1 : PLAYBACK_FRACTION_CAP_BEFORE_END;
  return Math.max(previous, Math.min(ceiling, elapsed / total));
};
