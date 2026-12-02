import {
  estimateSpeechSeconds,
  pauseAfterChunk,
  estimateChunkSeconds,
  tryEstimateChunkSeconds,
  type VoiceReference,
} from '../utils/read-aloud/estimateSpeechSeconds';
import {
  parseVoiceReference,
  voiceReferenceOf,
} from '../utils/read-aloud/readAloudVoiceReference';
import { REVERB_MAX_CHUNK_SECONDS } from '../constants/read-aloud';

const VOICE: VoiceReference = {
  transcript:
    'This is the reference clip transcript of the voice which says some words aloud.',
  frames: 150,
  speechFrames: 120,
};

const EN =
  'The quick brown fox jumps over the lazy dog. It was a bright cold day in April, and the clocks were striking thirteen! Nobody expected what came next; however, everyone listened carefully. Was it truly over?';
const PL =
  'Dzień dobry, to jest krótki przykład tekstu po polsku. Czy zadziała tak, jak oczekujemy? Mamy nadzieję, że tak! Zobaczymy, co się wydarzy dalej.';
const DE =
  'Guten Morgen, dies ist ein kurzes Beispiel auf Deutsch. Funktioniert es so, wie wir es erwarten? Wir hoffen es sehr! Gleich sehen wir, was als Nächstes passiert.';
const LONG = Array(12).fill(EN).join(' ');
const OPENER = 'The quick brown fox jumps over the lazy dog.';
const REST = EN.slice(OPENER.length + 1);

const LIBRARY_DEFAULT_MAX_CHUNK_SECONDS = 20;

const estimate = (text: string, speed: number, voice = VOICE) =>
  estimateSpeechSeconds({
    segments: [text],
    voice,
    speed,
    maxChunkSeconds: LIBRARY_DEFAULT_MAX_CHUNK_SECONDS,
  });

describe('estimateSpeechSeconds against the library length model', () => {
  it.each([
    ['a very short text', 'Hello there.', 0.75, 2.095],
    ['a very short text', 'Hello there.', 1, 1.615],
    ['a very short text', 'Hello there.', 1.5, 1.135],
    ['english', EN, 0.75, 16.78],
    ['english', EN, 1, 12.66],
    ['english', EN, 1.5, 8.54],
    ['polish', PL, 0.75, 11.655],
    ['polish', PL, 1, 8.775],
    ['polish', PL, 1.5, 5.895],
    ['german', DE, 0.75, 12.975],
    ['german', DE, 1, 9.775],
    ['german', DE, 1.5, 6.575],
    ['a text split into many chunks', LONG, 0.75, 199.945],
    ['a text split into many chunks', LONG, 1, 149.72],
    ['a text split into many chunks', LONG, 1.5, 99.845],
  ])('%s at speed %s', (_name, text, speed, expected) => {
    expect(estimate(text, speed as number)).toBeCloseTo(expected as number, 3);
  });

  it('adds the pause of the opener as its own chunk', () => {
    const split = estimateSpeechSeconds({
      segments: [OPENER, REST],
      voice: VOICE,
      speed: 1,
      maxChunkSeconds: LIBRARY_DEFAULT_MAX_CHUNK_SECONDS,
    });
    expect(split).toBeCloseTo(12.795, 3);
    expect(split).toBeGreaterThan(estimate(EN, 1));
  });

  it('paces by the whole recording when no speech frames are known', () => {
    const recording = { ...VOICE, speechFrames: undefined };
    expect(estimate(EN, 1, recording)).toBeCloseTo(15.74, 3);
  });

  it('ignores blank segments and whitespace runs', () => {
    const spaced = estimateSpeechSeconds({
      segments: ['', EN.replace(/ /g, '  \n'), '   '],
      voice: VOICE,
      speed: 1,
      maxChunkSeconds: LIBRARY_DEFAULT_MAX_CHUNK_SECONDS,
    });
    expect(spaced).toBeCloseTo(12.66, 3);
  });

  it('gets shorter as the speed goes up', () => {
    expect(estimate(EN, 1.5)).toBeLessThan(estimate(EN, 1));
    expect(estimate(EN, 1)).toBeLessThan(estimate(EN, 0.75));
  });
});

describe('the chunks the estimate expects', () => {
  const LONGEST_PAUSE_SECONDS = 1;

  it('are as short as the ones the synthesis is asked for', () => {
    const [chunks = []] = estimateChunkSeconds({
      segments: [EN],
      voice: VOICE,
      speed: 1,
    });
    const [libraryChunks = []] = estimateChunkSeconds({
      segments: [EN],
      voice: VOICE,
      speed: 1,
      maxChunkSeconds: LIBRARY_DEFAULT_MAX_CHUNK_SECONDS,
    });
    expect(chunks.length).toBeGreaterThan(libraryChunks.length);
    for (const seconds of chunks) {
      expect(seconds).toBeLessThanOrEqual(
        REVERB_MAX_CHUNK_SECONDS + LONGEST_PAUSE_SECONDS
      );
    }
  });
});

describe('pauseAfterChunk', () => {
  it.each([
    ['A sentence.', 0.375],
    ['A question?', 0.5],
    ['An outcry!', 0.25],
    ['Something;', 0.4],
    ['Trailing off...', 1],
    ['A comma,', 0.13],
    ['A colon:', 0.25],
    ['A dash-', 0.2],
    ['No mark', 0],
    ['Quoted “end.”', 0.375],
    ['Bracketed (end.)  ', 0.375],
  ])('%s', (chunk, seconds) => {
    expect(pauseAfterChunk(chunk)).toBe(seconds);
  });
});

describe('voice reference', () => {
  it('reads the frames and speech frames of a preset voice file', () => {
    const json = JSON.stringify({
      codes: new Array(8 * 150).fill(1),
      transcript: 'Hello.',
      language: 'en',
      speech_frames: 120,
    });
    expect(parseVoiceReference(json)).toEqual({
      transcript: 'Hello.',
      frames: 150,
      speechFrames: 120,
    });
  });

  it('leaves speech frames out when the file has none', () => {
    const json = JSON.stringify({
      codes: new Array(16).fill(1),
      transcript: 'Hi.',
    });
    expect(parseVoiceReference(json)?.speechFrames).toBeUndefined();
  });

  it.each([
    [
      'codes that are not a whole number of frames',
      { codes: [1, 2, 3], transcript: 'x' },
    ],
    ['a missing transcript', { codes: new Array(16).fill(1) }],
    ['a non-object file', 5],
  ])('rejects %s', (_name, content) => {
    expect(parseVoiceReference(JSON.stringify(content))).toBeNull();
  });

  it('takes a custom voice from its stored codes', () => {
    expect(
      voiceReferenceOf({
        codes: new BigInt64Array(8 * 100),
        transcript: 'Mine.',
        language: 'en',
        speechFrames: 80,
      })
    ).toEqual({ transcript: 'Mine.', frames: 100, speechFrames: 80 });
  });
});

describe('estimateChunkSeconds', () => {
  it('lists the chunks of every segment and sums to the whole estimate', () => {
    const segments = [OPENER, REST];
    const chunks = estimateChunkSeconds({ segments, voice: VOICE, speed: 1 });
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.length).toBeGreaterThan(0);
    expect(chunks.flat().reduce((a, b) => a + b, 0)).toBeCloseTo(
      estimateSpeechSeconds({ segments, voice: VOICE, speed: 1 }),
      10
    );
  });

  it('keeps an empty entry for a blank segment', () => {
    expect(
      estimateChunkSeconds({
        segments: ['  ', OPENER],
        voice: VOICE,
        speed: 1,
      })[0]
    ).toEqual([]);
  });
});

describe('tryEstimateChunkSeconds', () => {
  it('returns the chunks when they can be estimated', () => {
    expect(
      tryEstimateChunkSeconds({ segments: [EN], voice: VOICE, speed: 1 })
    ).toEqual(estimateChunkSeconds({ segments: [EN], voice: VOICE, speed: 1 }));
  });

  it('returns null instead of throwing', () => {
    expect(
      tryEstimateChunkSeconds({
        segments: [EN],
        voice: null as unknown as VoiceReference,
        speed: 1,
      })
    ).toBeNull();
  });

  it('returns null for an estimate that is not a number', () => {
    expect(
      tryEstimateChunkSeconds({ segments: [EN], voice: VOICE, speed: 0 })
    ).toBeNull();
  });
});
