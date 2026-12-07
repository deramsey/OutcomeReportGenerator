import { describe, expect, it } from 'vitest';
import { parseGradebook } from './parser';

const fileName = 'test.csv';

describe('parseGradebook input validation', () => {
  it('rejects an empty file, including a file containing only a UTF-8 BOM', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]).buffer;
    for (const bytes of [new ArrayBuffer(0), bom]) {
      expect(() => parseGradebook(fileName, bytes)).toThrow(
        expect.objectContaining({ code: 'empty', params: { fileName } }),
      );
    }
  });

  it('rejects malformed UTF-8 and UTF-16 without a BOM', () => {
    for (const octets of [[0xc3, 0x28], [0x53, 0x00, 0x74, 0x00]]) {
      expect(() => parseGradebook(fileName, new Uint8Array(octets).buffer)).toThrow(
        expect.objectContaining({ code: 'wrong-encoding', params: { fileName } }),
      );
    }
  });

  it('checks the 25 MiB limit before decoding', () => {
    const maxBytes = 25 * 1024 * 1024;
    expect(() => parseGradebook(fileName, new ArrayBuffer(maxBytes + 1))).toThrow(
      expect.objectContaining({ code: 'too-large', params: { fileName, maxBytes } }),
    );
  });
});
