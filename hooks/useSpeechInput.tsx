import { useCallback, useRef, useState } from 'react';
import type { WhisperLanguage } from 'react-native-executorch';
import { AudioManager, AudioRecorder } from 'react-native-audio-api';
import { OnAudioReadyEventType } from 'react-native-audio-api/lib/typescript/events/types';
import { useStableCallback } from './useStableCallback';
import {
  STTStore,
  useSTTStore,
  type SpeechToTextModule,
} from '../store/sttStore';
import { chooseDictationLanguage } from '../utils/chooseDictationLanguage';
import { sttModelKindFor } from '../utils/dictationLanguage';

interface Options {
  onAudioData?: (data: number[]) => void;
}

type StartReturnType = Promise<AsyncGenerator<
  { committed: string; nonCommitted: string },
  void,
  unknown
> | null>;

export type Status = 'loading' | 'idle' | 'listening' | 'processing';

interface Result extends Pick<STTStore, 'loadProgress' | 'isDownloading'> {
  start: () => StartReturnType;
  stop: () => Promise<boolean>;
  abandon: () => void;
  status: Status;
}

export const SAMPLE_RATE = 16000;
export const AUDIO_LENGTH_SECONDS = 0.15;
const BUFFER_LENGTH = Math.floor(SAMPLE_RATE * AUDIO_LENGTH_SECONDS);

export function useSpeechInput({ onAudioData }: Options = {}): Result {
  const statusRef = useRef<Status>('idle');
  const [status, setStatus] = useState<Status>(statusRef.current);

  const changeStatus = useCallback((newStatus: Status) => {
    statusRef.current = newStatus;
    useSTTStore.getState().setDictating(newStatus !== 'idle');

    // echo status as state for rendering
    setStatus(newStatus);
  }, []);

  const recorder = useRef<null | AudioRecorder>(null);
  if (!recorder.current) {
    recorder.current = new AudioRecorder();
  }

  const stt = useSTTStore();
  const openModule = useRef<SpeechToTextModule | null>(null);

  const handleAudioData = useStableCallback(
    async ({ buffer }: OnAudioReadyEventType) => {
      try {
        const channelData = buffer.getChannelData(0);
        openModule.current?.streamInsert(channelData);
        onAudioData?.(Array.from(channelData));
      } catch (error) {
        console.error('Error handling audio data:', error);
      }
    }
  );

  const isStartCanceled = useRef(false);
  const sessionClaim = useRef(0);
  const start = useCallback(async (): StartReturnType => {
    if (statusRef.current !== 'idle') return null;

    const claim = useSTTStore.getState().claimAudioSession();
    sessionClaim.current = claim;
    openModule.current = null;
    let streamingModule: SpeechToTextModule | null = null;
    try {
      isStartCanceled.current = false;
      changeStatus('loading');

      const language = await chooseDictationLanguage();
      if (!language || isStartCanceled.current) {
        changeStatus('idle');
        return null;
      }

      AudioManager.setAudioSessionOptions({
        iosCategory: 'playAndRecord',
        iosMode: 'spokenAudio',
      });
      await AudioManager.setAudioSessionActivity(true);
      await closeOpenStream();
      await stt.ensureLoaded(sttModelKindFor(language));

      if (isStartCanceled.current) {
        releaseAudioSession(claim);
        return null;
      }

      streamingModule = useSTTStore.getState().module!;
      openModule.current = streamingModule;
      const transcript = openTranscript(streamingModule, language);
      changeStatus('listening');
      throwIfRecorderFailed(
        recorder.current!.onAudioReady(
          {
            sampleRate: SAMPLE_RATE,
            bufferLength: BUFFER_LENGTH,
            channelCount: 1,
          },
          handleAudioData
        )
      );
      throwIfRecorderFailed(await recorder.current!.start());
      if (!isStillListening(statusRef)) recorder.current!.stop();

      return followToTheEnd(transcript, () => changeStatus('idle'));
    } catch (error) {
      closeAbandonedStream(streamingModule);
      releaseAudioSession(claim);
      changeStatus('idle');
      throw error;
    }
  }, [stt, handleAudioData]);

  const stop = useCallback(async () => {
    if (statusRef.current === 'loading') {
      isStartCanceled.current = true;
      changeStatus('idle');
      return true;
    }

    if (statusRef.current !== 'listening') return true;

    try {
      changeStatus('processing');
      recorder.current!.stop();
      openModule.current?.streamStop();
      releaseAudioSession(sessionClaim.current);
      return true;
    } catch (error) {
      console.error('Error finishing audio recording:', error);
      closeAbandonedStream(openModule.current);
      releaseAudioSession(sessionClaim.current);
      changeStatus('idle');
      return false;
    }
  }, [changeStatus]);

  const abandon = useCallback(() => {
    if (statusRef.current === 'idle') return;
    isStartCanceled.current = true;
    try {
      recorder.current?.stop();
    } catch (error) {
      console.error('Error stopping the recorder:', error);
    }
    closeAbandonedStream(openModule.current ?? useSTTStore.getState().module);
    releaseAudioSession(sessionClaim.current);
    changeStatus('idle');
  }, [changeStatus]);

  return {
    loadProgress: stt.loadProgress,
    isDownloading: stt.isDownloading,
    start,
    stop,
    abandon,
    status,
  };
}

function isStillListening(status: { current: Status }) {
  return status.current === 'listening';
}

function throwIfRecorderFailed(
  result: { status: 'success' } | { status: 'error'; message: string } | void
) {
  if (result && result.status === 'error') {
    throw new Error(`Recorder failed: ${result.message}`);
  }
}

function releaseAudioSession(claim: number) {
  if (useSTTStore.getState().audioSessionOwner !== claim) return;
  AudioManager.setAudioSessionActivity(false);
}

function closeAbandonedStream(module: SpeechToTextModule | null) {
  try {
    module?.streamStop();
  } catch (error) {
    console.error('Error closing an abandoned transcript stream:', error);
  }
}

async function closeOpenStream() {
  const { module, streamEnd } = useSTTStore.getState();
  if (!streamEnd) return;
  closeAbandonedStream(module);
  await streamEnd;
}

interface OpenTranscript<T> {
  source: AsyncGenerator<T, void, unknown>;
  firstUpdate: Promise<IteratorResult<T, void>>;
}

const reportedOnceRead = () => undefined;

function openTranscript(module: SpeechToTextModule, language: WhisperLanguage) {
  const source = module.stream({ language });
  const firstUpdate = source.next();
  firstUpdate.catch(reportedOnceRead);
  return { source, firstUpdate };
}

async function* followToTheEnd<T>(
  { source, firstUpdate }: OpenTranscript<T>,
  onEnd: () => void
) {
  let settle!: () => void;
  useSTTStore.getState().trackStream(
    new Promise<void>((resolve) => {
      settle = resolve;
    })
  );
  const endStream = () => {
    settle();
    useSTTStore.getState().discardModule();
  };

  let leftByConsumer = false;
  try {
    let next = await readFirstOrDiscardModule(firstUpdate);
    while (!next.done) {
      leftByConsumer = true;
      yield next.value;
      leftByConsumer = false;
      next = await source.next();
    }
  } finally {
    if (leftByConsumer) readToTheEnd(source).then(endStream);
    else endStream();
  }

  onEnd();
}

async function readFirstOrDiscardModule<T>(
  firstUpdate: Promise<IteratorResult<T, void>>
) {
  try {
    return await firstUpdate;
  } catch (error) {
    useSTTStore.getState().discardModule();
    throw error;
  }
}

async function readToTheEnd(source: AsyncGenerator<unknown, void, unknown>) {
  try {
    let next = await source.next();
    while (!next.done) next = await source.next();
  } catch (error) {
    console.error('Error closing an abandoned transcript stream:', error);
  }
}
