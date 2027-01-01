import { withoutInlineHtml } from '../utils/inlineHtml';

describe('HTML tags a connected model writes into its answer', () => {
  it('shows a numeric exponent as a superscript instead of a raw tag', () => {
    expect(withoutInlineHtml('O(n<sup>2</sup>) and 10<sup>-3</sup>')).toBe(
      'O(n²) and 10⁻³'
    );
  });

  it('keeps an exponent it has no superscript for readable', () => {
    expect(withoutInlineHtml('e<sup>x+y</sup>')).toBe('e^(x+y)');
  });

  it('shows a chemical index as a subscript', () => {
    expect(
      withoutInlineHtml('H<sub>2</sub>O, a<sub>k</sub> and x<sub>max</sub>')
    ).toBe('H₂O, aₖ and xₘₐₓ');
  });

  it('turns a line break tag into a line break', () => {
    expect(withoutInlineHtml('first<br>second<br/>third')).toBe(
      'first\nsecond\nthird'
    );
  });

  it('keeps a table row on one line when a cell holds a line break tag', () => {
    expect(withoutInlineHtml('| a<br>b | c |')).toBe('| a b | c |');
  });

  it('leaves code untouched', () => {
    const code = 'Use `x<sup>2</sup>` or\n```html\n<sup>2</sup><br>\n```';
    expect(withoutInlineHtml(code)).toBe(code);
  });

  it('leaves code that is still streaming untouched', () => {
    const code = 'Here:\n```html\n<sup>2</sup>';
    expect(withoutInlineHtml(code)).toBe(code);
  });

  it('hides a tag that has only half arrived while the answer streams', () => {
    expect(withoutInlineHtml('n<su')).toBe('n');
    expect(withoutInlineHtml('n<sup>2</')).toBe('n2');
  });

  it('leaves comparisons and other text with angle brackets alone', () => {
    expect(withoutInlineHtml('if a < b and b > c then List<String>')).toBe(
      'if a < b and b > c then List<String>'
    );
  });
});
