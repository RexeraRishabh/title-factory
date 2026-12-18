import type { File, StatusId } from './files.ts';
import { type Requirement, sameRequirement } from './read/commitment.ts';
import type { PayoffLetter } from './read/payoff.ts';
import type { Estoppel, Every } from './read/estoppel.ts';

export const owners = { seller: 'Seller', buyer: 'Buyer', lender: 'Lender', title: 'Title company' } as const;
export type Owner = keyof typeof owners;

/** The three values a closer confirmed from a payoff letter, and which of them differ from what the letter was read to say. */
export type ConfirmedPayoff = { amount: number; goodThrough: string; perDiem: number; corrected: (keyof PayoffLetter)[] };

/** A payoff task's letter as read, and the values once the closer confirms them. */
export type Payoff = { letter: PayoffLetter; confirmed?: ConfirmedPayoff };


/** How far a confirmed payoff falls short of closing: the days between its good-through date and closing, and what they add at the per diem. Nothing when it holds through closing. */
export const payoffShortfall = (file: File, payoff: ConfirmedPayoff): { days: number; cost: number } | undefined => {
  const days = Math.round((Date.parse(`${file.closingDate}T00:00:00Z`) - Date.parse(`${payoff.goodThrough}T00:00:00Z`)) / (24 * 60 * 60 * 1000));
  return days > 0 ? { days, cost: Math.round(days * payoff.perDiem * 100) / 100 } : undefined;
};
/** The amounts a person confirmed from one estoppel, in dollars and cents. */
export type EstoppelValues = { association: string; dues: number; duesEvery: Every; specialAssessment: number; transferFee: number };

/** One association's estoppel on an HOA task: what it says, and once confirmed the checked values, naming those the person changed. */
export type EstoppelRecord = { read: Estoppel; confirmed?: EstoppelValues & { corrected: (keyof EstoppelValues)[] } };

/** A requirement on a file: due on a day (YYYY-MM-DD) before closing, open until marked done. Only a payoff task carries a payoff; an HOA task holds one estoppel record per association, in the order added. */
export type Task = Requirement & { due: string; done: boolean; payoff?: Payoff; estoppels?: EstoppelRecord[] };

/** A record's values as they stand: the confirmed ones, else what the estoppel says. */
export const estoppelValues = (record: EstoppelRecord): { [K in keyof EstoppelValues]: EstoppelValues[K] | null } =>
  record.confirmed ?? { association: record.read.association.value, dues: record.read.dues.value, duesEvery: record.read.duesEvery.value, specialAssessment: record.read.specialAssessment.value, transferFee: record.read.transferFee.value };

/** The tasks a commitment's requirements become on a file, soonest due first. */
export const tasksFor = (file: File, requirements: Requirement[]): Task[] => requirements
  .map(requirement => ({ ...requirement, done: false, due: new Date(Date.parse(`${file.closingDate}T00:00:00Z`) - requirement.daysBeforeClosing * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) }))
  .sort((a, b) => b.daysBeforeClosing - a.daysBeforeClosing);

/**
 * A revised commitment's tasks on a file: each requirement still listed keeps its task, with its done state and what was recorded on it, under the revision's wording;
 * a new requirement is an open task. Also how many were kept, and the tasks added and dropped.
 */
export const reviseTasks = (file: File, before: Task[], requirements: Requirement[]): { tasks: Task[]; kept: number; added: Task[]; dropped: Task[] } => {
  const left = [...before];
  const added: Task[] = [];
  const tasks = tasksFor(file, requirements).map(task => {
    const at = left.findIndex(old => sameRequirement(old.source, task.source));
    if (at >= 0) return { ...left.splice(at, 1)[0]!, source: task.source };
    added.push(task);
    return task;
  });
  return { tasks, kept: tasks.length - added.length, added, dropped: left };
};

/** Where a file stands given its tasks: with none open it is clear to close, with any open it is back in curative. Every other status, and a file with no tasks, stays as set. */
export const statusWith = (status: StatusId, tasks: Task[] = []): StatusId =>
  !tasks.length || (status !== 'curative' && status !== 'clear-to-close') ? status : tasks.some(task => !task.done) ? 'curative' : 'clear-to-close';
