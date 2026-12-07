import type { AppWarning, ParseError } from '../shared/types';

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
