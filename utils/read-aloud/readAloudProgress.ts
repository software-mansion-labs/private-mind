import { PLAYBACK_FRACTION_CAP_BEFORE_END } from '../../constants/read-aloud';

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

const SECONDS_PER_MINUTE = 60;

export const elapsedSecondsOf = (
  fraction: number,
  totalSeconds: number | null
): number => {
  if (!totalSeconds || totalSeconds <= 0) return 0;
  return Math.min(totalSeconds, Math.max(0, fraction * totalSeconds));
};

export const formatPlaybackClock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE);
  const rest = whole % SECONDS_PER_MINUTE;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
};
