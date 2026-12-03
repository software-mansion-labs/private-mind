import { declinedReplyFor } from '../utils/tools/declinedReply';

describe('declinedReplyFor', () => {
  it.each([
    ['Text Ania that I will be late.', 'Cancelled. Nothing was done.'],
    [
      'Napisz do Ani SMS-a, że spóźnię się 10 minut.',
      'Anulowano. Nic nie zostało zrobione.',
    ],
    ['मुझे ताज महल नक्शे पर दिखाओ।', 'रद्द कर दिया गया। कुछ नहीं किया गया।'],
  ])('answers "%s" in its own language', (question, reply) => {
    expect(declinedReplyFor(question)).toBe(reply);
  });

  it('gives no reply when the language is unclear, so the model answers', () => {
    expect(declinedReplyFor('⏱ 10')).toBeUndefined();
  });
});
