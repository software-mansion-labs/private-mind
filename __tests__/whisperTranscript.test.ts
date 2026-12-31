import { withoutNonSpeechNotes } from '../utils/whisperTranscript';

describe('withoutNonSpeechNotes', () => {
  it('leaves nothing of the notes Whisper wrote for fifteen seconds of room noise on the S24', () => {
    expect(
      withoutNonSpeechNotes(
        '(speaking in foreign language) [BLANK_AUDIO] (mumbling) [inaudible]'
      )
    ).toBe('');
  });

  it('leaves nothing of the capitalised notes Whisper wrote for silence in Hindi on the S20 FE', () => {
    expect(withoutNonSpeechNotes('(Song) (Spanish)')).toBe('');
  });

  it('drops a capitalised sound note next to dictated words', () => {
    expect(withoutNonSpeechNotes('(Music) Remind me to call Anna.')).toBe(
      'Remind me to call Anna.'
    );
  });

  it('drops sound notes Whisper writes in the dictation language', () => {
    expect(withoutNonSpeechNotes('Hola a todos (Aplausos).')).toBe(
      'Hola a todos.'
    );
    expect(withoutNonSpeechNotes('(Muzyka)')).toBe('');
  });

  it('sends nothing when only punctuation is left after the notes', () => {
    expect(withoutNonSpeechNotes('[BLANK_AUDIO] .')).toBe('');
  });

  it('keeps the words spoken around a note', () => {
    expect(
      withoutNonSpeechNotes('Book a table for two [BLANK_AUDIO] at eight.')
    ).toBe('Book a table for two at eight.');
  });

  it('drops a square-bracket note whatever its case, as the legacy engine did', () => {
    expect(withoutNonSpeechNotes('[Music] Hello there. [MUSIC PLAYING]')).toBe(
      'Hello there.'
    );
  });

  it('keeps a parenthesis that carries dictated content rather than a sound', () => {
    expect(withoutNonSpeechNotes('Call Anna (Kraków office) tomorrow.')).toBe(
      'Call Anna (Kraków office) tomorrow.'
    );
  });

  it('does not leave a space in front of the punctuation after a dropped note', () => {
    expect(withoutNonSpeechNotes('Thanks (laughs).')).toBe('Thanks.');
  });

  it('leaves an ordinary sentence untouched', () => {
    expect(withoutNonSpeechNotes('What is the weather in Warsaw?')).toBe(
      'What is the weather in Warsaw?'
    );
  });
});
