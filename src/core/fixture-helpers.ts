import { readFileSync } from 'node:fs';
import { parseGradebook } from './parser';

const fixtures = new URL('../../fixtures/', import.meta.url);

export function readExpected<T>(directory: string): T {
  return JSON.parse(readFileSync(new URL(`${directory}/expected.json`, fixtures), 'utf8')) as T;
}

export function parseFixture(directory: string, file: string) {
  const bytes = readFileSync(new URL(`${directory}/${file}`, fixtures));
  return parseGradebook(file, Uint8Array.from(bytes).buffer);
}
