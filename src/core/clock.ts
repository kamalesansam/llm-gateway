/** Time in milliseconds. The gateway never reads the system clock itself, so tests and the replay can set it. */
export interface Clock {
  now(): number;
  /** Resolves after `ms`, or as soon as the signal aborts. It never rejects. */
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms, signal) =>
    new Promise((resolve) => {
      if (ms <= 0 || signal?.aborted) return resolve();
      const done = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal?.addEventListener("abort", done);
    }),
};

interface Timer {
  readonly due: number;
  readonly wake: () => void;
}

/** Lets every promise that is ready to run do so: a message arrives only after the microtasks are done. */
function drain(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/**
 * A clock that only moves when it is told to. Moving it wakes each sleeper at its own time, in
 * order, and lets the woken code run before the next one, so many calls can overlap in one replay.
 */
export class ManualClock implements Clock {
  private time: number;
  private timers: Timer[] = [];

  constructor(start = 0) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  set(time: number): void {
    if (time < this.time)
      throw new RangeError(`the clock cannot run backwards: ${time} < ${this.time}`);
    this.time = time;
  }

  sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0 || signal?.aborted) return Promise.resolve();
    return new Promise((resolve) => {
      const wake = () => {
        this.timers = this.timers.filter((other) => other !== timer);
        signal?.removeEventListener("abort", wake);
        resolve();
      };
      const timer: Timer = { due: this.time + ms, wake };
      this.timers.push(timer);
      signal?.addEventListener("abort", wake);
    });
  }

  /** Moves to `time`, waking every sleeper due by then. */
  async advanceTo(time: number): Promise<void> {
    await drain();
    for (let next = this.next(); next && next.due <= time; next = this.next()) {
      this.set(next.due);
      next.wake();
      await drain();
    }
    this.set(time);
  }

  /** Moves from sleeper to sleeper until the work is done, and returns its result. */
  async run<T>(work: Promise<T>): Promise<T> {
    let done = false;
    const finish = () => (done = true);
    work.then(finish, finish);
    await drain();
    while (!done) {
      const next = this.next();
      if (next) {
        this.set(next.due);
        next.wake();
      }
      await drain();
    }
    return work;
  }

  /** The sleeper due first. Two due at the same moment wake in the order they fell asleep. */
  private next(): Timer | undefined {
    return this.timers.reduce<Timer | undefined>(
      (first, timer) => (first === undefined || timer.due < first.due ? timer : first),
      undefined,
    );
  }
}
