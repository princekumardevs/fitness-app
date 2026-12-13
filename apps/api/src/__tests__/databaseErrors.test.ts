import { expect, it } from 'vitest';
import { databaseErrorSummary } from '../db.js';

const synthetic = 'mongodb+srv://placeholder:sample-only@invalid.invalid';

it.each([
  ['MongoParseError', 'Invalid MongoDB connection configuration'],
  ['MongooseServerSelectionError', 'MongoDB server selection failed'],
  ['MongoNetworkTimeoutError', 'MongoDB network failure'],
])('keeps a safe diagnostic for %s without interpolating error details', (name, category) => {
  const error = new Error(synthetic, { cause: new Error(synthetic) });
  error.name = name;
  expect(databaseErrorSummary(error)).toBe(category);
});

it('reports authentication failure without logging the server response', () => {
  const error = Object.assign(new Error(synthetic), {
    code: 18,
    errorResponse: { message: synthetic },
  });
  expect(databaseErrorSummary(error)).toBe('MongoDB authentication failed');
});

it('withholds untrusted error names, strings and non-Error objects', () => {
  for (const thrown of [
    synthetic,
    Object.assign(new Error(), { name: synthetic }),
    { message: synthetic },
  ]) {
    expect(databaseErrorSummary(thrown)).toBe('Unexpected error (details withheld)');
  }
});
