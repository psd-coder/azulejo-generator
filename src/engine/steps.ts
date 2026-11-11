// Work that pauses between its steps. A step is a `yield`, and the generator returns its
// result at the end.
export type Steps<TResult> = Generator<void, TResult, void>;

// A render gives the thread back this often, so the thread can read new messages, such as
// the abort of a render that is out of date.
const SLICE_MS = 10;

let sliceStart = performance.now();

// A message to our own port queues behind the messages that are already waiting. A
// continuation of `scheduler.yield()` runs before them, so in a worker an abort message would
// wait until the whole render ends.
export function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

// Gives the thread back when the current slice is over, then stops if `signal` has aborted.
export async function checkpoint(signal: AbortSignal): Promise<void> {
  if (performance.now() - sliceStart >= SLICE_MS) {
    await nextTask();
    sliceStart = performance.now();
  }
  signal.throwIfAborted();
}

// Runs `steps` to the end with a checkpoint after each step.
export async function run<TResult>(steps: Steps<TResult>, signal: AbortSignal): Promise<TResult> {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    await checkpoint(signal);
  }
}
