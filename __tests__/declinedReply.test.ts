import { declinedReplyIn } from '../utils/tools/declinedReply';

describe('declinedReplyIn', () => {
  it.each([
    ['en', 'Cancelled. Nothing was done.'],
    ['pl', 'Anulowano. Nic nie zostało zrobione.'],
    ['hi', 'रद्द कर दिया गया। कुछ नहीं किया गया।'],
  ])('answers in %s', (code, reply) => {
    expect(declinedReplyIn(code)).toBe(reply);
  });

  it('gives no reply for a language it has no line for, so the model answers', () => {
    expect(declinedReplyIn('sv')).toBeUndefined();
    expect(declinedReplyIn(undefined)).toBeUndefined();
  });
});
