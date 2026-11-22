import { dlopen, FFIType, read } from "bun:ffi";
import { mkdir, open, readFile } from "node:fs/promises";
import { constants, homedir } from "node:os";
import { join, resolve } from "node:path";
import { performance } from "node:perf_hooks";

const LOCK_EX = 2;
const LOCK_NB = 4;
const LOCK_TIMEOUT_MS = 30_000;

const symbols = {
  flock: { args: [FFIType.i32, FFIType.i32], returns: FFIType.i32 },
  __errno_location: { args: [], returns: FFIType.ptr },
} as const;

function openLibc() {
  return dlopen("libc.so.6", symbols);
}

let libc: ReturnType<typeof openLibc> | undefined;

export function stateDirectory(): string {
  return resolve(process.env.MYBUDDY_STATE_DIR || join(homedir(), ".local/state/mybuddy"));
}

export async function readOptionalFile(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function withFileLock<T>(dir: string, name: string, fn: () => Promise<T>): Promise<T> {
  // Lock the stable sidecar inode. Closing the descriptor (including on process death)
  // releases the kernel lock, while the data file can safely be replaced with rename.
  const { flock, __errno_location } = (libc ??= openLibc()).symbols;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const lock = await open(join(dir, name), "a", 0o600);
  try {
    const deadline = performance.now() + LOCK_TIMEOUT_MS;
    while (flock(lock.fd, LOCK_EX | LOCK_NB) !== 0) {
      const errno = read.i32(__errno_location()!);
      if (errno !== constants.errno.EAGAIN && errno !== constants.errno.EINTR) {
        throw new Error(`Could not acquire ${name} (errno ${errno})`);
      }
      if (performance.now() >= deadline) throw new Error(`Timed out acquiring ${name}`);
      // Let a transaction already running in this process make progress.
      await Bun.sleep(10);
    }
    return await fn();
  } finally {
    await lock.close();
  }
}
