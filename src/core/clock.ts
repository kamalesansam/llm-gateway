/** Time in milliseconds. The gateway never reads the system clock itself, so tests and the replay can set it. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

/** A clock that only moves when it is told to. */
export class ManualClock implements Clock {
  private time: number;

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
}
