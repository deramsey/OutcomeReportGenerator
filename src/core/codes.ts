import type { AppWarning, CalcError, ParseError } from '../shared/types';

export type ParseFailure =
  | (ParseError & { code: 'empty' | 'wrong-encoding' | 'not-a-gradebook'; params: { fileName: string } })
  | (ParseError & { code: 'too-large'; params: { fileName: string; maxBytes: number } });

export type WorkerParseFailure = ParseFailure | (ParseError & { code: 'unexpected'; params: { fileName: string } });

export type ParserWarning =
  | (AppWarning & { code: 'test-student-excluded'; severity: 'info'; params: { fileName: string } })
  | (AppWarning & {
      code: 'non-numeric-scores';
      severity: 'warning';
      params: { fileName: string; assignment: string; count: number };
    });

export type MergerWarning = AppWarning & (
  | { code: 'duplicate-student'; severity: 'warning'; params: { student: string; fileNames: string } }
  | { code: 'files-look-like-different-courses'; severity: 'warning'; params: Record<string, never> }
  | { code: 'name-match-proposal'; severity: 'warning'; params: { name: string; pointsPossible: string } }
  | { code: 'points-conflict'; severity: 'blocking'; params: { name: string; values: string } }
);

export type CalculationFailure = CalcError & (
  | { code: 'unknown-assignment'; params: { assignmentKey: string } }
  | { code: 'bad-target'; params: { reason: 'invalid-target' } }
  | { code: 'no-points-possible'; params: { assignment: string } }
  | { code: 'no-counted-students'; params: { nonNumeric: number } }
);
