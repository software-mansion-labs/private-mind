export type CalculationResult =
  { ok: true; value: number } | { ok: false; error: string };

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'operator'; value: string }
  | { kind: 'name'; value: string }
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'comma' };

const MAX_EXPRESSION_LENGTH = 200;
const MAX_RESULT_DECIMALS = 10;

const SYMBOL_ALIASES: [RegExp, string][] = [
  [/[×✕·]/g, '*'],
  [/(?<=[\d)]\s*)[xX](?=\s*[\d(.])/g, '*'],
  [/÷/g, '/'],
  [/[−–—]/g, '-'],
  [/\*\*/g, '^'],
];

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  round: (value, digits = 0) => {
    const scale = 10 ** digits;
    return Math.round(value * scale) / scale;
  },
  floor: Math.floor,
  ceil: Math.ceil,
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E };

const BINARY_PRECEDENCE: Record<string, number> = {
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
  '^': 3,
};

const normalize = (expression: string): string =>
  SYMBOL_ALIASES.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    expression
  )
    .replace(/(\d)\s+(?=\d{3}\b)/g, '$1')
    .replace(/(\d),(?=\d{3}\b)/g, '$1');

const tokenize = (expression: string): Token[] | null => {
  const tokens: Token[] = [];
  const pattern =
    /\s*(?:(\d+(?:\.\d+)?|\.\d+)|([a-zA-Z]+)|([+\-*/^%])|(\()|(\))|(,))/y;
  let index = 0;
  while (index < expression.length) {
    pattern.lastIndex = index;
    const match = pattern.exec(expression);
    if (!match) {
      return expression.slice(index).trim() === '' ? tokens : null;
    }
    index = pattern.lastIndex;
    if (match[1] !== undefined) {
      tokens.push({ kind: 'number', value: Number(match[1]) });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'name', value: match[2].toLowerCase() });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'operator', value: match[3] });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'open' });
    } else if (match[5] !== undefined) {
      tokens.push({ kind: 'close' });
    } else {
      tokens.push({ kind: 'comma' });
    }
  }
  return tokens;
};

class Parser {
  private position = 0;

  constructor(private readonly tokens: Token[]) {}

  parse(): number {
    const value = this.expression(0);
    if (this.position < this.tokens.length) throw new Error('Unexpected input');
    return value;
  }

  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  private expression(minPrecedence: number): number {
    let left = this.unary();
    for (;;) {
      const token = this.peek();
      if (token?.kind !== 'operator') return left;
      const precedence = BINARY_PRECEDENCE[token.value];
      if (precedence === undefined || precedence < minPrecedence) return left;
      this.position += 1;
      const rightAssociative = token.value === '^';
      const right = this.expression(
        rightAssociative ? precedence : precedence + 1
      );
      left = applyBinary(token.value, left, right);
    }
  }

  private unary(): number {
    const token = this.peek();
    if (
      token?.kind === 'operator' &&
      (token.value === '-' || token.value === '+')
    ) {
      this.position += 1;
      const operand = this.expression(BINARY_PRECEDENCE['*']);
      return token.value === '-' ? -operand : operand;
    }
    return this.postfix(this.primary());
  }

  private postfix(value: number): number {
    let result = value;
    while (
      this.peek()?.kind === 'operator' &&
      (this.peek() as { value: string }).value === '%'
    ) {
      this.position += 1;
      result /= 100;
    }
    return result;
  }

  private primary(): number {
    const token = this.peek();
    if (!token) throw new Error('Expression ended early');
    this.position += 1;
    if (token.kind === 'number') return token.value;
    if (token.kind === 'open') {
      const value = this.expression(0);
      this.expect('close');
      return value;
    }
    if (token.kind === 'name') return this.named(token.value);
    throw new Error('Unexpected symbol');
  }

  private named(name: string): number {
    if (name in CONSTANTS && this.peek()?.kind !== 'open') {
      return CONSTANTS[name];
    }
    const fn = FUNCTIONS[name];
    if (!fn) throw new Error(`Unknown function ${name}`);
    this.expect('open');
    const args = [this.expression(0)];
    while (this.peek()?.kind === 'comma') {
      this.position += 1;
      args.push(this.expression(0));
    }
    this.expect('close');
    return fn(...args);
  }

  private expect(kind: 'open' | 'close'): void {
    if (this.peek()?.kind !== kind) throw new Error('Unbalanced parentheses');
    this.position += 1;
  }
}

const applyBinary = (operator: string, left: number, right: number): number => {
  switch (operator) {
    case '+':
      return left + right;
    case '-':
      return left - right;
    case '*':
      return left * right;
    case '/':
      if (right === 0) throw new Error('Division by zero');
      return left / right;
    default:
      return left ** right;
  }
};

const tidyNumber = (value: number): number =>
  Number(value.toFixed(MAX_RESULT_DECIMALS));

export const calculate = (expression: string): CalculationResult => {
  if (!expression.trim()) return { ok: false, error: 'Empty expression' };
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    return { ok: false, error: 'Expression too long' };
  }
  const tokens = tokenize(normalize(expression.replace(/[=]\s*$/, '')));
  if (!tokens || tokens.length === 0) {
    return { ok: false, error: 'Not an arithmetic expression' };
  }
  try {
    const value = new Parser(tokens).parse();
    if (!Number.isFinite(value))
      return { ok: false, error: 'No finite result' };
    return { ok: true, value: tidyNumber(value) };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
};
