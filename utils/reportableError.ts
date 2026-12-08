import {
  EMPTY_ERROR_MESSAGE,
  MAX_THROWN_VALUE_DESCRIPTION_LENGTH,
  NON_ERROR_THROWN_PREFIX,
} from '../constants/error-report';

interface ErrorLike {
  message: string;
  name?: unknown;
  stack?: unknown;
}

const hasText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isErrorLike = (value: unknown): value is ErrorLike =>
  typeof value === 'object' &&
  value !== null &&
  hasText((value as { message?: unknown }).message);

const describeThrownValue = (value: unknown): string => {
  if (value === undefined || value === null) return String(value);
  let description: string;
  try {
    description = JSON.stringify(value) ?? String(value);
  } catch {
    description = Object.prototype.toString.call(value);
  }
  return `${typeof value} ${description}`.slice(
    0,
    MAX_THROWN_VALUE_DESCRIPTION_LENGTH
  );
};

const copyWithMessage = (source: Error, message: string): Error => {
  const copy = new Error(message);
  copy.name = source.name;
  if (hasText(source.stack)) copy.stack = source.stack;
  return copy;
};

const withNonEmptyMessage = (error: Error): Error => {
  if (hasText(error.message)) return error;
  try {
    error.message = EMPTY_ERROR_MESSAGE;
  } catch {
    return copyWithMessage(error, EMPTY_ERROR_MESSAGE);
  }
  return error.message === EMPTY_ERROR_MESSAGE
    ? error
    : copyWithMessage(error, EMPTY_ERROR_MESSAGE);
};

const fromErrorLike = (value: ErrorLike): Error => {
  const error = new Error(value.message);
  if (hasText(value.name)) error.name = value.name;
  if (hasText(value.stack)) error.stack = value.stack;
  return error;
};

export const toReportableError = (thrown: unknown): Error => {
  if (thrown instanceof Error) return withNonEmptyMessage(thrown);
  if (isErrorLike(thrown)) return fromErrorLike(thrown);
  if (hasText(thrown)) return new Error(thrown);
  return new Error(`${NON_ERROR_THROWN_PREFIX}${describeThrownValue(thrown)}`);
};
