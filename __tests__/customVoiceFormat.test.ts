import type { ReverbVoice } from 'react-native-executorch';
import {
  parseCustomVoice,
  serializeCustomVoice,
} from '../utils/customVoiceFormat';

const INFO = { id: 'abc', name: 'My voice', language: 'en' as const };

const voiceWith = (codes: bigint[]): ReverbVoice => ({
  codes: BigInt64Array.from(codes),
  transcript: 'Hello there.',
  language: 'en',
  speechFrames: 120,
});

describe('custom voice serialization', () => {
  it('restores the codes exactly, beyond the range a number can hold', () => {
    const codes = [
      0n,
      1n,
      -1n,
      9007199254740993n,
      -9007199254740993n,
      9223372036854775807n,
      -9223372036854775808n,
      1024n,
    ];
    const restored = parseCustomVoice(
      serializeCustomVoice(INFO, voiceWith(codes))
    ).voice;

    expect(restored.codes).toBeInstanceOf(BigInt64Array);
    expect(Array.from(restored.codes)).toEqual(codes);
  });

  it('keeps the name, transcript, language and speech frames', () => {
    const parsed = parseCustomVoice(
      serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
    );
    expect(parsed.info).toEqual(INFO);
    expect(parsed.voice.transcript).toBe('Hello there.');
    expect(parsed.voice.language).toBe('en');
    expect(parsed.voice.speechFrames).toBe(120);
  });

  it('refuses a file whose codes do not fill the eight codebooks', () => {
    const json = serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)));
    const damaged = JSON.stringify({
      ...JSON.parse(json),
      codes: ['1', '2', '3'],
    });
    expect(() => parseCustomVoice(damaged)).toThrow('damaged');
  });

  it('refuses a file with a language the model does not speak', () => {
    const json = serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)));
    const damaged = JSON.stringify({ ...JSON.parse(json), language: 'xx' });
    expect(() => parseCustomVoice(damaged)).toThrow('damaged');
  });

  it('refuses codes that are not integers', () => {
    const json = serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)));
    const damaged = JSON.stringify({
      ...JSON.parse(json),
      codes: new Array(8).fill('1.5'),
    });
    expect(() => parseCustomVoice(damaged)).toThrow('damaged');
  });
});
