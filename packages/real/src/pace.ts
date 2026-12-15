import { refusal } from "./gate.ts";

export type Pace = { run(call: () => Promise<Response>): Promise<Response> };

/** One Kréta call at a time with a pause between them. A 429 or a run of errors stops it for good: no retries. */
export function createPace(options: { sleep: (ms: number) => Promise<void>; pauseMs?: number; maxErrorsInRow?: number }): Pace {
  const { sleep, pauseMs = 1000, maxErrorsInRow = 3 } = options;
  let queue: Promise<unknown> = Promise.resolve();
  let first = true;
  let errors = 0;
  let stopped = false;
  const stoppedAnswer = () => refusal(503, "leallt", "A Kréta hibát jelzett, a valódi fiók módja leállt. Indítsd újra később.");

  const step = async (call: () => Promise<Response>): Promise<Response> => {
    if (stopped) return stoppedAnswer();
    if (!first) await sleep(pauseMs);
    first = false;
    try {
      const res = await call();
      if (res.status === 429) stopped = true;
      errors = res.status >= 500 ? errors + 1 : 0;
      if (errors >= maxErrorsInRow) stopped = true;
      return res;
    } catch (err) {
      if (++errors >= maxErrorsInRow) stopped = true;
      throw err;
    }
  };

  return {
    run(call) {
      const next = queue.then(() => step(call));
      queue = next.catch(() => undefined);
      return next;
    },
  };
}
