import { handoffReplyIn } from '../utils/tools/handoffReply';

describe('handoffReplyIn', () => {
  it('tells the user where the draft waits, in their language', () => {
    expect(handoffReplyIn('en', ['call'])).toBe(
      'The number is ready in your phone app. Tap Call there to start the call.'
    );
    expect(handoffReplyIn('pl', ['message'])).toBe(
      'Wiadomość czeka w aplikacji do SMS-ów. Wyślij ją stamtąd.'
    );
  });

  it('says whether the new contact was saved, as the contacts app reported', () => {
    expect(handoffReplyIn('pl', ['contact-saved'])).toBe(
      'Kontakt jest zapisany.'
    );
    expect(handoffReplyIn('pl', ['contact-not-saved'])).toBe(
      'Kontakt nie został zapisany: formularz zamknięto.'
    );
  });

  it('gives one line per kind of app that opened', () => {
    expect(handoffReplyIn('en', ['message', 'message', 'email'])).toBe(
      'The message is ready in your messaging app. Tap Send there to send it.\n' +
        'The email is ready in your mail app. Tap Send there to send it.'
    );
  });

  it('gives no reply for a language it has no line for, so the model answers', () => {
    expect(handoffReplyIn('sv', ['call'])).toBeUndefined();
    expect(handoffReplyIn(undefined, ['call'])).toBeUndefined();
  });
});
