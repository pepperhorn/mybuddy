import type { State, ThreadState } from "./types";

export function threadState(s: State, threadId: string): ThreadState {
  if (Object.hasOwn(s.threads, threadId)) return s.threads[threadId];
  const thread = { lastPosition: 0, autoCount: 0 };
  Object.defineProperty(s.threads, threadId, {
    value: thread, enumerable: true, configurable: true, writable: true,
  });
  return thread;
}

export function bumpAuto(s: State, threadId: string, cap: number): { allowed: boolean; count: number } {
  const thread = threadState(s, threadId);
  if (thread.autoCount >= cap) return { allowed: false, count: thread.autoCount };
  thread.autoCount++;
  return { allowed: true, count: thread.autoCount };
}

export function humanSpoke(s: State, threadId: string, at: string): void {
  const thread = threadState(s, threadId);
  thread.autoCount = 0;
  thread.lastHumanAt = at;
}
