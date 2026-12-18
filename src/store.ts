import { readFileSync } from 'node:fs';
import type { File } from './files.ts';

/** Every file, loaded once at start; changes live in memory only. */
export const files: File[] = JSON.parse(readFileSync(new URL('../data/files.json', import.meta.url), 'utf8'));

/** Adds a newly opened file under the next file number. */
export const openFile = (details: Omit<File, 'id' | 'status'>): File => {
  const file: File = { ...details, id: String(Math.max(...files.map(file => Number(file.id))) + 1), status: 'opened' };
  files.push(file);
  return file;
};
