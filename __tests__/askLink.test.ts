import { questionFromLink } from '../utils/askLink';

describe('questionFromLink', () => {
  it('takes the question a shortcut put in the link', () => {
    expect(questionFromLink('  Jaka jest stolica Peru? ')).toBe(
      'Jaka jest stolica Peru?'
    );
  });

  it('takes the first value when the link repeats the parameter', () => {
    expect(questionFromLink(['pierwsze', 'drugie'])).toBe('pierwsze');
  });

  it('opens a plain new chat for a missing or blank question', () => {
    expect(questionFromLink(undefined)).toBeUndefined();
    expect(questionFromLink('   ')).toBeUndefined();
    expect(questionFromLink([])).toBeUndefined();
  });

  it('keeps an outside link from pouring an unbounded text into the composer', () => {
    expect(questionFromLink('a'.repeat(5000))).toHaveLength(2000);
  });
});
