import { readFileSync } from 'node:fs';
import type { File } from './files.ts';
import type { Task } from './tasks.ts';

/** A file as data/files.json stores it: the closing date is a number of days from today, negative once closed, and so is a deadline given as a number. */
type Sample = Omit<File, 'closingDate' | 'contingencies'> & { closesInDays: number; contingencies?: { name: string; deadline: string | number | null }[] };

/** Every sample file, with its closing date set from the given day. */
export const loadFiles = (today: Date): File[] => {
  const samples: Sample[] = JSON.parse(readFileSync(new URL('../data/files.json', import.meta.url), 'utf8'));
  const day = (days: number) => new Date(today.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return samples.map(({ closesInDays, contingencies, ...file }) => ({
    ...file,
    closingDate: day(closesInDays),
    ...(contingencies && { contingencies: contingencies.map(({ name, deadline }) => ({ name, deadline: typeof deadline === 'number' ? day(deadline) : deadline })) }),
  }));
};

/** Every file, loaded once at start; changes live in memory only. */
export const files: File[] = loadFiles(new Date());

/** Each file's tasks by file id, in the order the file page lists them; a file without a commitment has none. */
export const tasks = new Map<string, Task[]>();

/** Adds a newly opened file under the next file number, first in the list, confirmed now. */
export const openFile = (details: Omit<File, 'id' | 'status' | 'confirmedAt'>): File => {
  const file: File = { ...details, id: String(Math.max(...files.map(file => Number(file.id))) + 1), status: 'opened', confirmedAt: new Date().toISOString() };
  files.unshift(file);
  return file;
};
