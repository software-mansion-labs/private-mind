import { toReportableError } from '../utils/reportableError';
import {
  EMPTY_ERROR_MESSAGE,
  MAX_THROWN_VALUE_DESCRIPTION_LENGTH,
  NON_ERROR_THROWN_PREFIX,
} from '../constants/error-report';

describe('turning a thrown value into an Error with a message', () => {
  it('passes an Error with a message through untouched', () => {
    const error = new TypeError('x is undefined');
    expect(toReportableError(error)).toBe(error);
    expect(error.message).toBe('x is undefined');
  });

  it('fills in an empty message, keeping the name and the stack', () => {
    const error = new RangeError();
    const stack = error.stack;

    const reportable = toReportableError(error);

    expect(reportable).toBe(error);
    expect(reportable.name).toBe('RangeError');
    expect(reportable.message).toBe(EMPTY_ERROR_MESSAGE);
    expect(reportable.stack).toBe(stack);
  });

  it('copies a frozen Error that has no message', () => {
    const error = Object.freeze(new Error('   '));

    const reportable = toReportableError(error);

    expect(reportable).not.toBe(error);
    expect(reportable.message).toBe(EMPTY_ERROR_MESSAGE);
    expect(reportable.stack).toBe(error.stack);
  });

  it('rebuilds an error-like object as an Error with its name and stack', () => {
    const reportable = toReportableError({
      name: 'CodedError',
      message: 'ERR_FILE_NOT_FOUND',
      stack: 'CodedError: ERR_FILE_NOT_FOUND\n    at read',
    });

    expect(reportable).toBeInstanceOf(Error);
    expect(reportable.name).toBe('CodedError');
    expect(reportable.message).toBe('ERR_FILE_NOT_FOUND');
    expect(reportable.stack).toContain('at read');
  });

  it('uses a thrown string as the message', () => {
    expect(toReportableError('model not loaded').message).toBe(
      'model not loaded'
    );
  });

  it.each([
    [undefined, 'undefined'],
    [null, 'null'],
    [0, 'number 0'],
    ['', 'string ""'],
    [{}, 'object {}'],
    [{ message: '' }, 'object {"message":""}'],
  ])('describes %p instead of leaving the message empty', (thrown, text) => {
    expect(toReportableError(thrown).message).toBe(
      `${NON_ERROR_THROWN_PREFIX}${text}`
    );
  });

  it('describes a value that cannot be serialised', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(toReportableError(circular).message).toBe(
      `${NON_ERROR_THROWN_PREFIX}object [object Object]`
    );
  });

  it('keeps the description of a huge value short', () => {
    const message = toReportableError({ blob: 'y'.repeat(10_000) }).message;
    expect(message.length).toBeLessThanOrEqual(
      NON_ERROR_THROWN_PREFIX.length + MAX_THROWN_VALUE_DESCRIPTION_LENGTH
    );
  });
});
