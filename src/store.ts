import { readFileSync } from 'node:fs';
import type { File } from './files.ts';
import { requirementFor } from './read/commitment.ts';
import { statusWith, type Task, tasksFor } from './tasks.ts';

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

/** The sample files' requirements from data/tasks.json, as each file's tasks by file id. */
export const loadTasks = (files: File[]): Map<string, Task[]> => {
  const seeds: Record<string, { source: string; done: boolean }[]> = JSON.parse(readFileSync(new URL('../data/tasks.json', import.meta.url), 'utf8'));
  return new Map(files.filter(file => seeds[file.id]).map(file => {
    const seeded = seeds[file.id]!;
    return [file.id, tasksFor(file, seeded.map(seed => requirementFor(seed.source))).map(task => ({ ...task, done: seeded.find(seed => seed.source === task.source)!.done }))];
  }));
};

/** Each file's tasks by file id, in the order the file page lists them; a file without a commitment has none. */
export const tasks = loadTasks(files);

/** What the last revised commitment changed on a file, by file id, until the closer dismisses it: how many requirements it kept, the titles it reworded (and whether that task had been done), added and dropped. */
export const revisions = new Map<string, { kept: number; replaced: { title: string; wasDone: boolean }[]; added: string[]; dropped: string[] }>();

/** The file a page's address names, if any. */
export const fileAt = (id: string): File | undefined => files.find(file => encodeURIComponent(file.id) === id);

/** Every file, each settled against its tasks first, so the list and the file page agree. */
export const settledFiles = (): File[] => {
  for (const each of files) each.status = statusWith(each.status, tasks.get(each.id));
  return files;
};

/** Adds a newly opened file under the next file number, first in the list, confirmed now. */
export const openFile = (details: Omit<File, 'id' | 'status' | 'confirmedAt'>): File => {
  const file: File = { ...details, id: String(Math.max(...files.map(file => Number(file.id))) + 1), status: 'opened', confirmedAt: new Date().toISOString() };
  files.unshift(file);
  return file;
};
