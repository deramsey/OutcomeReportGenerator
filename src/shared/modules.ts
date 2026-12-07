// MODULE INTERFACES. Owned by the PM. Implementations live in the folders noted below.
import type { ParsedGradebook, MergedClass, MergeChoices, Report, ReportOptions, CalcError } from './types';

// src/core/parser (Dev 1). Runs inside a Web Worker. Pure: no DOM, no network.
export type ParseGradebook = (fileName: string, bytes: ArrayBuffer) => ParsedGradebook; // throws ParseError

// src/core/merger (Dev 1). Pure.
export type MergeGradebooks = (parsed: ParsedGradebook[], choices: MergeChoices) => MergedClass;

// src/core/calculator (Dev 1). Pure. The ONLY place success rate / target math happens.
export type CalculateReport = (cls: MergedClass, options: ReportOptions, today: string) => Report | CalcError;

// src/pdf (Dev 2). Consumes a Report only.
export type RenderPdf = (report: Report) => Promise<Blob>;

// src/session (Dev 2). Holds parsed data in memory only; 30 minute idle expiry.
export interface Session {
  get(): { parsed: ParsedGradebook[]; choices: MergeChoices } | null;
  set(s: { parsed: ParsedGradebook[]; choices: MergeChoices }): void;
  clear(): void; // Start over
  onExpire(cb: () => void): void;
}
