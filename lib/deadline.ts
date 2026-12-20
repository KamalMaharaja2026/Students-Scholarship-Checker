/** A hard time budget for one request. Every outbound call gets a signal derived from it. */
export class Deadline {
  private end: number;
  private controller = new AbortController();
  constructor(ms: number) {
    this.end = Date.now() + ms;
    setTimeout(() => this.controller.abort(), ms).unref?.();
  }
  remaining(): number {
    return Math.max(0, this.end - Date.now());
  }
  expired(): boolean {
    return this.remaining() <= 0;
  }
  /** Signal that fires at the deadline or after `perCallMs`, whichever is first. */
  signal(perCallMs: number): AbortSignal {
    return AbortSignal.any([this.controller.signal, AbortSignal.timeout(Math.max(1, Math.min(perCallMs, this.remaining())))]);
  }
}
