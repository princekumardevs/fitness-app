import { z } from 'zod';

// Existing clients send UTC timestamps both with and without seconds.
export const timestamp = z.iso
  .datetime()
  .or(z.iso.datetime({ precision: -1 }))
  .or(z.date());

// Zod 4's int() also imposes safe-integer bounds. Keep the existing range checks.
export const integer = z.number().refine(Number.isInteger, 'Expected integer, received float');

export function compatibleSkipOptions(data: Record<string, unknown>) {
  return !(data.shiftRestOfWeek && data.multiDayEnd);
}
export const skipOptionsError = 'Use Skip Only for multiple days.';

function received(value: unknown) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isNaN(value)) return 'nan';
  return typeof value;
}

// Preserve the public validation messages without changing global Zod settings.
const apiError: z.core.$ZodErrorMap = (issue) => {
  const { input } = issue;
  switch (issue.code) {
    case 'invalid_type': {
      if (input === undefined) return 'Required';
      const expected = issue.expected === 'record' ? 'object' : issue.expected;
      return `Expected ${expected}, received ${received(input)}`;
    }
    case 'invalid_value': {
      if (input === undefined) return 'Required';
      const choices = issue.values.map((v) => `'${String(v)}'`).join(' | ');
      return typeof input === 'string'
        ? `Invalid enum value. Expected ${choices}, received '${input}'`
        : `Expected ${choices}, received ${received(input)}`;
    }
    case 'invalid_union':
      return typeof input === 'string' ? 'Invalid datetime' : 'Invalid input';
    case 'invalid_format':
      return 'Invalid';
    case 'too_small':
      return issue.origin === 'string'
        ? `String must contain at least ${issue.minimum} character(s)`
        : `Number must be greater than or equal to ${issue.minimum}`;
    case 'too_big':
      return `Number must be less than or equal to ${issue.maximum}`;
  }
};

export const apiValidation = { error: apiError };
