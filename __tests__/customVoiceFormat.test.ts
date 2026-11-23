import type { ReverbVoice } from 'react-native-executorch';
import {
  CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE,
  CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE,
  customVoiceTranscriptIssue,
  parseCustomVoice,
  serializeCustomVoice,
} from '../utils/customVoiceFormat';
import {
  CUSTOM_VOICE_FORMAT_VERSION,
  CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH,
} from '../constants/read-aloud';

const INFO = { id: 'abc', name: 'My voice', language: 'en' as const };

const voiceWith = (codes: bigint[]): ReverbVoice => ({
  codes: BigInt64Array.from(codes),
  transcript: 'Hello there.',
  language: 'en',
  speechFrames: 120,
});

describe('custom voice serialization', () => {
  it('restores the codes exactly as 64-bit integers', () => {
    const codes = [0n, 1n, 2n, 511n, 512n, 1022n, 1023n, 7n];
    const restored = parseCustomVoice(
      serializeCustomVoice(INFO, voiceWith(codes))
    ).voice;

    expect(restored.codes).toBeInstanceOf(BigInt64Array);
    expect(Array.from(restored.codes)).toEqual(codes);
  });

  it('writes the codes as decimal strings so no digit is lost', () => {
    const codes = [0n, 1n, 2n, 3n, 4n, 5n, 6n, 1023n];
    const stored = JSON.parse(serializeCustomVoice(INFO, voiceWith(codes)));
    expect(stored.codes).toEqual(codes.map(String));
  });

  it('writes the format version', () => {
    const stored = JSON.parse(
      serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
    );
    expect(stored.version).toBe(CUSTOM_VOICE_FORMAT_VERSION);
  });

  it('still reads a file saved before the version was written', () => {
    const stored = JSON.parse(
      serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
    );
    delete stored.version;
    expect(parseCustomVoice(JSON.stringify(stored)).info).toEqual(INFO);
  });

  it.each([0, -1, 99, 1.5, '1'])(
    'refuses an unknown format version %p',
    (version) => {
      const stored = JSON.parse(
        serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
      );
      expect(() =>
        parseCustomVoice(JSON.stringify({ ...stored, version }))
      ).toThrow('damaged');
    }
  );

  it.each([0, -3, 1.5, '12', null])(
    'refuses speech frames of %p',
    (speechFrames) => {
      const stored = JSON.parse(
        serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
      );
      expect(() =>
        parseCustomVoice(JSON.stringify({ ...stored, speechFrames }))
      ).toThrow('damaged');
    }
  );

  it('accepts a voice with no speech frames', () => {
    const stored = JSON.parse(
      serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
    );
    delete stored.speechFrames;
    expect(
      parseCustomVoice(JSON.stringify(stored)).voice.speechFrames
    ).toBeUndefined();
  });

  it.each([['-1'], ['1024'], ['2047'], ['9007199254740993']])(
    'refuses the code %s, outside 0 to 1023',
    (code) => {
      const stored = JSON.parse(
        serializeCustomVoice(INFO, voiceWith(new Array(8).fill(3n)))
      );
      const codes = [...stored.codes];
      codes[4] = code;
      expect(() =>
        parseCustomVoice(JSON.stringify({ ...stored, codes }))
      ).toThrow('damaged');
    }
  );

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

describe('customVoiceTranscriptIssue', () => {
  it('asks for a transcript when it is empty or blank', () => {
    expect(customVoiceTranscriptIssue('')).toBe(
      CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE
    );
    expect(customVoiceTranscriptIssue('   \n')).toBe(
      CUSTOM_VOICE_TRANSCRIPT_EMPTY_MESSAGE
    );
  });

  it('refuses a transcript past the cap but accepts one at the cap', () => {
    expect(
      customVoiceTranscriptIssue('a'.repeat(CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH))
    ).toBeNull();
    expect(
      customVoiceTranscriptIssue(
        'a'.repeat(CUSTOM_VOICE_TRANSCRIPT_MAX_LENGTH + 1)
      )
    ).toBe(CUSTOM_VOICE_TRANSCRIPT_TOO_LONG_MESSAGE);
  });
});
