// @vitest-environment node

import { afterEach, expect, it, vi } from 'vitest';
import { createSession } from './session';

const idleMs = 30 * 60 * 1000;
const value = { parsed: [], choices: { confirmedMatches: [], pointsPossible: {} } };

afterEach(() => vi.useRealTimers());

it('expires once thirty minutes after the last touch and clears data before notification', () => {
  vi.useFakeTimers();
  const session = createSession();
  const expired = vi.fn(() => expect(session.get()).toBeNull());
  session.onExpire(expired);
  session.set(value);
  vi.advanceTimersByTime(idleMs - 1);
  session.touch();
  vi.advanceTimersByTime(idleMs - 1);
  expect(session.get()).toBe(value);
  expect(expired).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  vi.advanceTimersByTime(idleMs);
  expect(expired).toHaveBeenCalledTimes(1);
});

it('clears immediately and cancels the old timer without announcing expiry', () => {
  vi.useFakeTimers();
  const session = createSession();
  const expired = vi.fn();
  session.onExpire(expired);
  session.set(value);
  vi.advanceTimersByTime(idleMs - 1);
  session.clear();
  expect(session.get()).toBeNull();
  session.set(value);
  vi.advanceTimersByTime(1);
  expect(session.get()).toBe(value);
  expect(expired).not.toHaveBeenCalled();
  vi.advanceTimersByTime(idleMs - 1);
  expect(session.get()).toBeNull();
  expect(expired).toHaveBeenCalledTimes(1);
});

it('expires by the injected clock even if the browser delays the timer', () => {
  vi.useFakeTimers();
  let now = 0;
  const session = createSession({
    now: () => now,
    setTimeout,
    clearTimeout,
  });
  const expired = vi.fn();
  session.onExpire(expired);
  session.set(value);
  now = idleMs;
  session.touch();
  expect(session.get()).toBeNull();
  expect(expired).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});
