import type { Session } from '../shared/modules';

const idleMs = 30 * 60 * 1000;

export interface SessionClock {
  now(): number;
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
}

const systemClock: SessionClock = {
  now: () => Date.now(),
  setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimeout: timer => globalThis.clearTimeout(timer),
};

export function createSession(clock: SessionClock = systemClock): Session & { touch(): void } {
  let data: ReturnType<Session['get']> = null;
  let deadline = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function stopTimer(): void {
    if (timer !== undefined) clock.clearTimeout(timer);
    timer = undefined;
  }

  function clear(): void {
    stopTimer();
    data = null;
  }

  function expireIfIdle(): void {
    if (data === null || clock.now() < deadline) return;
    clear();
    for (const listener of listeners) listener();
  }

  function schedule(): void {
    timer = clock.setTimeout(() => {
      timer = undefined;
      expireIfIdle();
      if (data !== null && timer === undefined) schedule();
    }, Math.max(0, deadline - clock.now()));
  }

  function renew(): void {
    stopTimer();
    deadline = clock.now() + idleMs;
    schedule();
  }

  return {
    get() {
      expireIfIdle();
      return data;
    },
    set(value) {
      data = value;
      renew();
    },
    clear,
    onExpire(listener) {
      listeners.add(listener);
    },
    touch() {
      expireIfIdle();
      if (data !== null) renew();
    },
  };
}
