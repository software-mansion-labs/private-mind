import type { ReadAloudPhase } from '../store/readAloudStore';
import {
  createLiveSession,
  type LivePhase,
  type LiveTurn,
} from '../utils/live-mode/liveSession';
import type { LiveTranscriber } from '../utils/live-mode/liveTranscriber';
import type { SpeechEvent } from '../utils/live-mode/utteranceBuffer';

const CHUNK = new Float32Array(2400).fill(0.3);

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const setup = (transcripts: string[], sendAccepted = true) => {
  const world = {
    clock: 0,
    generating: false,
    speech: 'idle' as ReadAloudPhase,
    events: [] as SpeechEvent[],
    detect: null as (() => SpeechEvent | undefined) | null,
    phases: [] as LivePhase[],
    heard: [] as string[],
    sent: [] as string[],
    turns: [] as LiveTurn[],
    errors: [] as unknown[],
    stoppedAnswers: 0,
    sourceStarts: 0,
    sourceStops: 0,
    released: 0,
    onChunk: null as null | ((chunk: Float32Array) => void),
    waits: [] as (() => void)[],
    sendOutcome: null as null | Promise<boolean>,
  };
  const transcriber = {
    engine: 'whisper',
    voiceDetector: {
      detectVoiceOnStream: () =>
        world.detect ? world.detect() : world.events.shift(),
      resetStream: jest.fn(),
    },
    transcribe: jest.fn(async () => transcripts.shift() ?? ''),
    release: jest.fn(),
  } as unknown as LiveTranscriber;
  const session = createLiveSession({
    transcriber,
    source: {
      start: async (onChunk) => {
        world.sourceStarts += 1;
        world.onChunk = onChunk;
      },
      stop: () => {
        world.sourceStops += 1;
      },
      release: () => {
        world.released += 1;
      },
    },
    send: async (text) => {
      world.sent.push(text);
      return world.sendOutcome ?? sendAccepted;
    },
    isGenerating: () => world.generating,
    hasAnswerText: () => world.generating,
    speechPhase: () => world.speech,
    stopAnswer: () => {
      world.stoppedAnswers += 1;
      world.generating = false;
      world.speech = 'idle';
    },
    onPhase: (phase) => world.phases.push(phase),
    onHeard: (text) => world.heard.push(text),
    onTurn: (turn) => world.turns.push(turn),
    onError: (error) => world.errors.push(error),
    now: () => world.clock,
    wait: (ms) =>
      new Promise<void>((resolve) => {
        world.waits.push(() => {
          world.clock += ms;
          resolve();
        });
      }),
  });
  const speak = () => {
    world.events.push('speechStart', undefined, 'speechEnd');
    world.onChunk!(CHUNK);
    world.onChunk!(CHUNK);
    world.onChunk!(CHUNK);
  };
  const tick = async () => {
    world.waits.shift()?.();
    await flush();
  };
  return { world, session, speak, tick, transcriber };
};

describe('live session', () => {
  it('hears a question, sends it, waits for the spoken answer and listens again', async () => {
    const { world, session, speak, tick } = setup(['What is a black hole?']);
    await session.start();
    speak();
    await flush();

    expect(world.sent).toEqual(['What is a black hole?']);
    expect(world.heard).toEqual(['What is a black hole?']);
    expect(world.phases).toEqual([
      'listening',
      'hearing',
      'transcribing',
      'answering',
    ]);

    world.generating = true;
    await tick();
    world.speech = 'speaking';
    await tick();
    world.generating = false;
    await tick();
    expect(world.sourceStarts).toBe(1);
    world.speech = 'finished';
    await tick();
    await tick();

    expect(world.turns).toHaveLength(1);
    expect(world.turns[0]).toMatchObject({
      heard: 'What is a black hole?',
      spoken: true,
      interrupted: false,
      generationStartMs: 200,
      firstSoundMs: 400,
    });
    expect(world.phases[world.phases.length - 1]).toBe('listening');
    expect(world.sourceStarts).toBe(2);
  });

  it('follows an answer whose send settles only after it was generated', async () => {
    const { world, session, speak, tick } = setup(['Hello there']);
    let settleSend!: (accepted: boolean) => void;
    world.sendOutcome = new Promise<boolean>((resolve) => {
      settleSend = resolve;
    });
    await session.start();
    speak();
    await flush();
    world.generating = true;
    world.speech = 'speaking';
    await tick();
    world.generating = false;
    settleSend(true);
    await tick();
    expect(world.phases[world.phases.length - 1]).toBe('answering');
    world.speech = 'finished';
    await tick();
    await tick();

    expect(world.turns[0]).toMatchObject({
      generationStartMs: 200,
      firstSoundMs: 200,
      answerEndMs: 600,
      spoken: true,
    });
    expect(world.phases[world.phases.length - 1]).toBe('listening');
  });

  it('keeps listening when the recogniser heard only silence', async () => {
    const { world, session, speak } = setup(['[BLANK_AUDIO]']);
    await session.start();
    speak();
    await flush();

    expect(world.sent).toEqual([]);
    expect(world.phases[world.phases.length - 1]).toBe('listening');
    expect(world.sourceStarts).toBe(2);
  });

  it('listens again when the chat refuses the message', async () => {
    const { world, session, speak, tick } = setup(['Hello there'], false);
    await session.start();
    speak();
    await flush();
    await tick();

    expect(world.sent).toEqual(['Hello there']);
    expect(world.turns).toEqual([]);
    expect(world.phases[world.phases.length - 1]).toBe('listening');
  });

  it('goes back to listening when an answer is generated but never spoken', async () => {
    const { world, session, speak, tick } = setup(['Hello there']);
    await session.start();
    speak();
    await flush();
    world.generating = true;
    await tick();
    world.generating = false;
    for (let i = 0; i < 30; i++) await tick();

    expect(world.turns[0]).toMatchObject({ spoken: false, firstSoundMs: null });
    expect(world.phases[world.phases.length - 1]).toBe('listening');
  });

  it('stops the answer and listens again when interrupted', async () => {
    const { world, session, speak, tick } = setup(['Tell me a long story']);
    await session.start();
    speak();
    await flush();
    world.generating = true;
    world.speech = 'speaking';
    await tick();
    session.interrupt();
    await tick();
    await tick();

    expect(world.stoppedAnswers).toBe(1);
    expect(world.turns[0].interrupted).toBe(true);
    expect(world.phases[world.phases.length - 1]).toBe('listening');
  });

  it('ignores audio that arrives while it is answering', async () => {
    const { world, session, speak, transcriber } = setup(['One', 'Two']);
    await session.start();
    speak();
    await flush();
    speak();
    await flush();

    expect(transcriber.transcribe).toHaveBeenCalledTimes(1);
    expect(world.sent).toEqual(['One']);
  });

  it('stops for good and reports no error for work cut short', async () => {
    const { world, session, speak, tick } = setup(['Hello there']);
    await session.start();
    speak();
    await flush();
    world.generating = true;
    await tick();
    session.stop();
    await tick();
    await tick();

    expect(world.phases[world.phases.length - 1]).toBe('off');
    expect(world.stoppedAnswers).toBe(1);
    expect(world.released).toBe(1);
    expect(world.errors).toEqual([]);
    expect(world.sourceStarts).toBe(1);
  });

  it('stops with an error when the voice detector keeps failing instead of listening deaf', async () => {
    const { world, session } = setup([]);
    world.detect = () => {
      throw new Error('detector broke');
    };
    await session.start();
    for (let i = 0; i < 5; i++) world.onChunk!(CHUNK);

    expect(world.errors).toHaveLength(1);
    expect(world.phases[world.phases.length - 1]).toBe('off');
    expect(world.released).toBe(1);
  });

  it('keeps listening through a single voice detector hiccup', async () => {
    const { world, session } = setup([]);
    let calls = 0;
    world.detect = () => {
      calls += 1;
      if (calls === 1) throw new Error('hiccup');
      return undefined;
    };
    await session.start();
    for (let i = 0; i < 8; i++) world.onChunk!(CHUNK);

    expect(world.errors).toEqual([]);
    expect(world.phases).toEqual(['listening']);
  });
});
