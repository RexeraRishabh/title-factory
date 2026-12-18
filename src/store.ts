import { readFileSync } from 'node:fs';
import type { File } from './files.ts';
import type { Task } from './tasks.ts';

/** Every file, loaded once at start; changes live in memory only. */
export const files: File[] = JSON.parse(readFileSync(new URL('../data/files.json', import.meta.url), 'utf8'));

/** Each file's tasks by file id, in the order the file page lists them; a file without a commitment has none. */
export const tasks = new Map<string, Task[]>();

/** Adds a newly opened file under the next file number, confirmed now. */
export const openFile = (details: Omit<File, 'id' | 'status' | 'confirmedAt'>): File => {
  const file: File = { ...details, id: String(Math.max(...files.map(file => Number(file.id))) + 1), status: 'opened', confirmedAt: new Date().toISOString() };
  files.push(file);
  return file;
};
