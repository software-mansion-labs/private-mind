import type { ReadAloudPhase } from '../../store/readAloudStore';
import type { LiveAudioSource } from './audioSource';
import { heardText } from './heardText';
import type { LiveTranscriber } from './liveTranscriber';
import {
  LIVE_SAMPLE_RATE_HZ,
  createUtteranceBuffer,
  type SpeechEvent,
} from './utteranceBuffer';

export const END_OF_TURN_SILENCE_MS = 900;
const ANSWER_POLL_MS = 200;
const ANSWER_START_TIMEOUT_MS = 90_000;
const SPEECH_START_GRACE_MS = 4_000;
const DETECTOR_FAILURES_TOLERATED = 5;
const BACK_TO_LISTENING_MS = 300;

export type LivePhase =
  'off' | 'starting' | 'listening' | 'hearing' | 'transcribing' | 'answering';

export interface LiveTurn {
  heard: string;
  utteranceSeconds: number;
  transcribeMs: number;
  generationStartMs: number | null;
  firstTextMs: number | null;
  firstSoundMs: number | null;
  answerEndMs: number;
  spoken: boolean;
  interrupted: boolean;
}

export interface LiveSessionDeps {
  transcriber: LiveTranscriber;
  source: LiveAudioSource;
  send: (text: string) => Promise<boolean>;
  isGenerating: () => boolean;
  hasAnswerText: () => boolean;
  speechPhase: () => ReadAloudPhase;
  stopAnswer: () => void;
  onPhase: (phase: LivePhase) => void;
  onHeard: (text: string) => void;
  onTurn?: (turn: LiveTurn) => void;
  onError: (error: unknown) => void;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export interface LiveSession {
  start: () => Promise<void>;
  interrupt: () => void;
  stop: () => void;
}

const SPEAKING_PHASES: ReadAloudPhase[] = [
  'preparing',
  'synthesizing',
  'speaking',
  'buffering',
  'paused',
];

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export const createLiveSession = (deps: LiveSessionDeps): LiveSession => {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? sleep;
  const buffer = createUtteranceBuffer();
  let active = false;
  let phase: LivePhase = 'off';
  let interrupted = false;

  const enter = (next: LivePhase) => {
    phase = next;
    deps.onPhase(next);
  };

  let detectorFailuresInARow = 0;
  const speechEventFor = (chunk: Float32Array): SpeechEvent => {
    try {
      const event = deps.transcriber.voiceDetector.detectVoiceOnStream(chunk, {
        detectionMargin: END_OF_TURN_SILENCE_MS,
      });
      detectorFailuresInARow = 0;
      return event;
    } catch (error) {
      detectorFailuresInARow += 1;
      if (detectorFailuresInARow >= DETECTOR_FAILURES_TOLERATED) throw error;
      return undefined;
    }
  };

  const answerSpoken = async (sentAt: number, sending: Promise<boolean>) => {
    let accepted: boolean | null = null;
    let generationStartMs: number | null = null;
    let generationEndedAt: number | null = null;
    let firstTextMs: number | null = null;
    let firstSoundMs: number | null = null;
    let sawSpeech = false;
    sending.then(
      (outcome) => {
        accepted = outcome;
      },
      () => {
        accepted = false;
      }
    );

    while (active && !interrupted && accepted !== false) {
      const elapsed = now() - sentAt;
      const generating = deps.isGenerating();
      const speech = deps.speechPhase();
      if (generating && generationStartMs === null) generationStartMs = elapsed;
      const generationOver =
        !generating && (generationStartMs !== null || accepted === true);
      if (generationOver && generationEndedAt === null) {
        generationEndedAt = now();
      }
      if (firstTextMs === null && deps.hasAnswerText()) firstTextMs = elapsed;
      if (SPEAKING_PHASES.includes(speech)) sawSpeech = true;
      if (speech === 'speaking' && firstSoundMs === null)
        firstSoundMs = elapsed;

      const neverStarted =
        accepted === null &&
        generationStartMs === null &&
        elapsed > ANSWER_START_TIMEOUT_MS;
      const speechOver = sawSpeech && !SPEAKING_PHASES.includes(speech);
      const staysSilent =
        !sawSpeech &&
        generationEndedAt !== null &&
        now() - generationEndedAt > SPEECH_START_GRACE_MS;
      if (neverStarted) break;
      if (generationEndedAt !== null && (speechOver || staysSilent)) break;
      await wait(ANSWER_POLL_MS);
    }

    return {
      refused: accepted === false,
      generationStartMs,
      firstTextMs,
      firstSoundMs,
      generationEndMs:
        generationEndedAt === null ? null : generationEndedAt - sentAt,
      answerEndMs: now() - sentAt,
      spoken: sawSpeech,
    };
  };

  const listen = async () => {
    if (!active) return;
    buffer.reset();
    deps.transcriber.voiceDetector.resetStream();
    interrupted = false;
    enter('listening');
    try {
      await deps.source.start(onChunk);
    } catch (error) {
      fail(error);
    }
  };

  const fail = (error: unknown) => {
    if (!active) return;
    deps.onError(error);
    stop();
  };

  const answer = async (utterance: Float32Array) => {
    deps.source.stop();
    enter('transcribing');
    const transcribeStartedAt = now();
    const heard = heardText(await deps.transcriber.transcribe(utterance));
    const transcribeMs = now() - transcribeStartedAt;
    if (!active) return;
    if (!heard) {
      await listen();
      return;
    }
    deps.onHeard(heard);
    enter('answering');
    const sentAt = now();
    const { refused, ...spoken } = await answerSpoken(sentAt, deps.send(heard));
    if (refused) {
      await listen();
      return;
    }
    deps.onTurn?.({
      heard,
      utteranceSeconds: utterance.length / LIVE_SAMPLE_RATE_HZ,
      transcribeMs,
      ...spoken,
      interrupted,
    });
    if (!active) return;
    await wait(BACK_TO_LISTENING_MS);
    await listen();
  };

  const onChunk = (chunk: Float32Array) => {
    if (!active || (phase !== 'listening' && phase !== 'hearing')) return;
    let event: SpeechEvent;
    try {
      event = speechEventFor(chunk);
    } catch (error) {
      fail(error);
      return;
    }
    const utterance = buffer.push(chunk, event);
    if (event === 'speechStart') enter('hearing');
    if (utterance) answer(utterance).catch(fail);
  };

  const stop = () => {
    if (!active && phase === 'off') return;
    const wasAnswering = phase === 'answering';
    active = false;
    deps.source.release();
    if (wasAnswering) deps.stopAnswer();
    enter('off');
  };

  return {
    start: async () => {
      if (active) return;
      active = true;
      await listen();
    },
    interrupt: () => {
      if (phase !== 'answering') return;
      interrupted = true;
      deps.stopAnswer();
    },
    stop,
  };
};
