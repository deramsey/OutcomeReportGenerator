/// <reference lib="webworker" />

import type { ParsedGradebook } from '../shared/types';
import type { ParseFailure, WorkerParseFailure } from './codes';
import { parseGradebook } from './parser';

export interface ParseRequest {
  fileName: string;
  bytes: ArrayBuffer;
}

export type ParseResponse =
  | { ok: true; gradebook: ParsedGradebook }
  | { ok: false; error: WorkerParseFailure };

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.addEventListener('message', ({ data }: MessageEvent<ParseRequest>) => {
  const { fileName, bytes } = data;
  let response: ParseResponse;
  try {
    response = { ok: true, gradebook: parseGradebook(fileName, bytes) };
  } catch (error) {
    const code = (error as Partial<ParseFailure> | null)?.code;
    switch (code) {
      case 'empty':
      case 'too-large':
      case 'wrong-encoding':
      case 'not-a-gradebook':
        response = { ok: false, error: error as ParseFailure };
        break;
      default:
        response = { ok: false, error: { code: 'unexpected', params: { fileName } } };
    }
  }
  worker.postMessage(response);
});
