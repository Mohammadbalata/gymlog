import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adjustRest,
  getRestSeconds,
  getRestState,
  remainingSeconds,
  setRestSeconds,
  startRest,
  stopRest,
} from '../src/utils/restTimer';

const left = () => remainingSeconds(getRestState()!);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-05T10:00:00') });
  setRestSeconds(90);
  stopRest();
});
afterEach(() => vi.useRealTimers());

describe('rest timer', () => {
  it('counts down from the configured length, by end time', () => {
    startRest();
    expect(left()).toBe(90);
    vi.advanceTimersByTime(10_500);
    expect(left()).toBe(80);
    vi.advanceTimersByTime(200_000);
    expect(left()).toBe(0);
  });

  it('adds and removes time, and stops when none is left', () => {
    startRest();
    adjustRest(15);
    expect(left()).toBe(105);
    expect(getRestState()!.total).toBe(105); // progress bar stays within 0..1
    adjustRest(-15);
    expect(left()).toBe(90);
    adjustRest(-100);
    expect(getRestState()).toBeNull();
  });

  it('restarts on the next set and can be skipped', () => {
    startRest();
    vi.advanceTimersByTime(60_000);
    startRest();
    expect(left()).toBe(90);
    stopRest();
    expect(getRestState()).toBeNull();
  });

  it('follows the setting; 0 turns it off', () => {
    setRestSeconds(120);
    startRest();
    expect(left()).toBe(120);
    setRestSeconds(0);
    expect(getRestSeconds()).toBe(0);
    expect(getRestState()).toBeNull();
    startRest();
    expect(getRestState()).toBeNull();
  });
});
