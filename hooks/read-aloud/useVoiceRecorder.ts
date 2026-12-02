import { useCallback, useEffect, useRef, useState } from 'react';
import { useStableCallback } from '../useStableCallback';
import { CUSTOM_VOICE_RECORDING_FAILED_MESSAGE } from '../../constants/copy/custom-voice';
import {
  createVoiceRecording,
  type VoiceRecording,
} from '../../utils/read-aloud/custom-voice/voiceRecording';

interface Options {
  onClip: (clip: Float32Array) => void;
  onError: (message: string) => void;
}

const messageOf = (error: unknown): string =>
  error instanceof Error
    ? error.message
    : CUSTOM_VOICE_RECORDING_FAILED_MESSAGE;

export const useVoiceRecorder = ({ onClip, onError }: Options) => {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const current = useRef<VoiceRecording | null>(null);
  const mounted = useRef(true);

  const stop = useStableCallback(async () => {
    const active = current.current;
    if (!active) return;
    current.current = null;
    setRecording(false);
    try {
      const clip = await active.stop();
      if (mounted.current) onClip(clip);
    } catch (error) {
      if (mounted.current) onError(messageOf(error));
    }
  });

  const start = useStableCallback(async () => {
    if (current.current) return;
    const next = createVoiceRecording({
      onSeconds: setSeconds,
      onLimit: () => {
        stop();
      },
    });
    current.current = next;
    setSeconds(0);
    setRecording(true);
    try {
      await next.start();
    } catch (error) {
      if (current.current !== next) return;
      current.current = null;
      setRecording(false);
      if (mounted.current) onError(messageOf(error));
    }
  });

  const abort = useCallback(async () => {
    const active = current.current;
    current.current = null;
    setRecording(false);
    await active?.abort();
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort();
    };
  }, [abort]);

  return { recording, seconds, start, stop, abort };
};
