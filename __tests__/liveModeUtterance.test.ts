import {
  MAX_UTTERANCE_SAMPLES,
  PRE_ROLL_SAMPLES,
  createUtteranceBuffer,
} from '../utils/live-mode/utteranceBuffer';
import { heardText } from '../utils/live-mode/heardText';

const CHUNK = 2400;
const chunkOf = (value: number) => new Float32Array(CHUNK).fill(value);

describe('utterance buffer', () => {
  it('returns nothing while nobody speaks', () => {
    const buffer = createUtteranceBuffer();
    for (let i = 0; i < 50; i++) {
      expect(buffer.push(chunkOf(0), undefined)).toBeNull();
    }
    expect(buffer.isHearing()).toBe(false);
  });

  it('keeps the half second before speech was detected', () => {
    const buffer = createUtteranceBuffer();
    for (let i = 0; i < 20; i++) buffer.push(chunkOf(0.1), undefined);
    buffer.push(chunkOf(0.5), 'speechStart');
    buffer.push(chunkOf(0.5), undefined);
    const utterance = buffer.push(chunkOf(0.5), 'speechEnd');

    const preRollChunks = Math.ceil(PRE_ROLL_SAMPLES / CHUNK);
    expect(utterance).not.toBeNull();
    expect(utterance!.length).toBe((preRollChunks + 3) * CHUNK);
    expect(utterance![0]).toBeCloseTo(0.1);
    expect(utterance![utterance!.length - 1]).toBeCloseTo(0.5);
  });

  it('starts clean after an utterance ends', () => {
    const buffer = createUtteranceBuffer();
    buffer.push(chunkOf(0.5), 'speechStart');
    buffer.push(chunkOf(0.5), 'speechEnd');
    expect(buffer.isHearing()).toBe(false);
    buffer.push(chunkOf(0.2), 'speechStart');
    const second = buffer.push(chunkOf(0.2), 'speechEnd');
    expect(second!.length).toBe(2 * CHUNK);
    expect(second![0]).toBeCloseTo(0.2);
  });

  it('ends an utterance that outgrows what the recogniser accepts', () => {
    const buffer = createUtteranceBuffer();
    buffer.push(chunkOf(0.5), 'speechStart');
    let utterance: Float32Array | null = null;
    let pushed = 1;
    while (!utterance) {
      utterance = buffer.push(chunkOf(0.5), undefined);
      pushed += 1;
    }
    expect(utterance.length).toBeGreaterThanOrEqual(MAX_UTTERANCE_SAMPLES);
    expect(pushed * CHUNK).toBe(utterance.length);
  });

  it('does not alias the recorder buffer it was handed', () => {
    const buffer = createUtteranceBuffer();
    const reused = chunkOf(0.5);
    buffer.push(reused, 'speechStart');
    reused.fill(0.9);
    const utterance = buffer.push(reused, 'speechEnd');
    expect(utterance![0]).toBeCloseTo(0.5);
  });
});

describe('heard text', () => {
  it.each([
    ['[BLANK_AUDIO]', ''],
    ['(mumbling)', ''],
    [' [Music] ', ''],
    ['...', ''],
    ['you', ''],
    ['Thanks for watching!', ''],
    ['<|nospeech|>', ''],
  ])('treats %s as silence', (transcript, expected) => {
    expect(heardText(transcript)).toBe(expected);
  });

  it('keeps what was said and drops the markers around it', () => {
    expect(heardText(' [BLANK_AUDIO] What is  a black hole? (laughs)')).toBe(
      'What is a black hole?'
    );
    expect(heardText('Thank you.')).toBe('Thank you.');
    expect(heardText('Czym jest czarna dziura?')).toBe(
      'Czym jest czarna dziura?'
    );
  });
});

describe('spoken style', () => {
  const { setSpokenStyle, spokenHistory, withSpokenStyle } = jest.requireActual(
    '../utils/live-mode/spokenStyle'
  );
  const conversation = Array.from({ length: 20 }, (_, i) => ({
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `message ${i}`,
  }));
  const withQuestion = [...conversation, { role: 'user', content: 'now' }];

  afterEach(() => setSpokenStyle(false));

  it('leaves the chat alone outside live mode', () => {
    expect(spokenHistory(withQuestion)).toBe(withQuestion);
    expect(withSpokenStyle('Be kind.')).toBe('Be kind.');
  });

  it('keeps only the latest exchanges in live mode, starting at a question', () => {
    setSpokenStyle(true);
    const kept = spokenHistory(withQuestion);
    expect(kept).toHaveLength(7);
    expect(kept[0]).toEqual({ role: 'user', content: 'message 14' });
    expect(kept[kept.length - 1].content).toBe('now');
  });

  it('adds the spoken instruction after the user’s own', () => {
    setSpokenStyle(true);
    expect(withSpokenStyle('Be kind.')).toMatch(
      /^Be kind\.\n\nThis is a spoken/
    );
    expect(withSpokenStyle('  ')).toMatch(/^This is a spoken/);
  });
});
