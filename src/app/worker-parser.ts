import type { ParseRequest, ParseResponse } from '../core/parser.worker';
import type { ParsedGradebook } from '../shared/types';

async function parseLocally(fileName: string, bytes: ArrayBuffer, signal?: AbortSignal) {
  const { parseGradebook } = await import('../core/parser');
  signal?.throwIfAborted();
  return parseGradebook(fileName, bytes);
}

export async function parseInWorker(
  fileName: string, bytes: ArrayBuffer, signal?: AbortSignal,
): Promise<ParsedGradebook> {
  signal?.throwIfAborted();
  if (typeof Worker === 'undefined') return parseLocally(fileName, bytes, signal);

  let worker: Worker;
  try {
    worker = new Worker(new URL('../core/parser.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return parseLocally(fileName, bytes, signal);
  }

  return new Promise((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener('abort', abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(signal?.reason);
    };
    const fallback = () => {
      finish();
      resolve(parseLocally(fileName, bytes, signal));
    };

    signal?.addEventListener('abort', abort, { once: true });
    worker.addEventListener('message', ({ data }: MessageEvent<ParseResponse>) => {
      finish();
      if (data.ok) resolve(data.gradebook);
      else reject(data.error);
    }, { once: true });
    worker.addEventListener('error', event => {
      event.preventDefault();
      fallback();
    }, { once: true });
    worker.addEventListener('messageerror', fallback, { once: true });

    const request: ParseRequest = { fileName, bytes };
    try {
      // Retain the original bytes in case the browser cannot load the worker.
      worker.postMessage(request);
    } catch {
      fallback();
    }
  });
}
