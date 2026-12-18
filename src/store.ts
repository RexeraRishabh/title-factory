import { readFileSync } from 'node:fs';
import type { File } from './files.ts';

/** Every file, loaded once at start; changes live in memory only. */
export const files: File[] = JSON.parse(readFileSync(new URL('../data/files.json', import.meta.url), 'utf8'));
