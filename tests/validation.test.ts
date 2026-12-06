import { describe, expect, it } from 'vitest';
import { cleanExerciseName, parseReps, parseWeight } from '../src/utils/validation';
import { isDateKey, todayKey } from '../src/utils/date';

describe('validation', () => {
  it('parses decimal weights including Arabic digits and separators', () => {
    expect(parseWeight('12.5')).toBe(12.5);
    expect(parseWeight('17,5')).toBe(17.5);
    expect(parseWeight('٢٢٫٥')).toBe(22.5);
    expect(parseWeight('0')).toBe(0);
    expect(parseWeight('-5')).toBeNull();
    expect(parseWeight('')).toBeNull();
    expect(parseWeight('abc')).toBeNull();
    expect(parseWeight('1e3')).toBeNull();
  });

  it('parses reps as positive integers only', () => {
    expect(parseReps('12')).toBe(12);
    expect(parseReps('١٠')).toBe(10);
    expect(parseReps('0')).toBeNull();
    expect(parseReps('8.5')).toBeNull();
    expect(parseReps('')).toBeNull();
  });

  it('cleans exercise names', () => {
    expect(cleanExerciseName('  ')).toBeNull();
    expect(cleanExerciseName(' بنش  برس ')).toBe('بنش برس');
  });

  it('handles local date keys', () => {
    expect(todayKey(new Date(2026, 0, 5, 1, 0))).toBe('2026-01-05');
    expect(isDateKey('2026-02-29')).toBe(false);
    expect(isDateKey('2028-02-29')).toBe(true);
  });
});
