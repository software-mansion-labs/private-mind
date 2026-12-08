import { stringArgument } from '../utils/tools/toolArguments';

describe('placeholders the model fills in for a missing detail', () => {
  it.each([
    'HH:MM',
    'YYYY-MM-DD HH:MM',
    'Email content to be provided',
    '...',
    'TBD',
    'someone',
  ])('reads %p as missing, so the tool asks the user for it', (value) => {
    expect(stringArgument({ time: value }, 'time')).toBeNull();
  });

  it('keeps a real value', () => {
    expect(stringArgument({ time: '21:00' }, 'time')).toBe('21:00');
  });
});
