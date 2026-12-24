import { expect, test } from 'vitest';
import { describeError } from './describeError.ts';

test('エラーの原因が列挙される', () => {
  const error = new Error('Could not start', { cause: new TypeError('Failed to fetch') });
  expect(describeError('yamaoki.test.app', error)).toBe('yamaoki.test.app\nError: Could not start\nTypeError: Failed to fetch');
});

test('原因の循環が終了する', () => {
  const error = new Error('Cycle');
  error.cause = error;
  expect(describeError('yamaoki.test.app', error).split('\n')).toHaveLength(9);
});
