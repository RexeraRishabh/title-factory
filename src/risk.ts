import type { File } from './files.ts';
import type { Task } from './tasks.ts';

export const labels = ['at risk', 'watch', 'on track'] as const;
export type Label = (typeof labels)[number];

/** A file with open requirements closing within this many days is at risk; further out it is watched. */
const atRiskWithin = 14;

/** What each kind of requirement is called while it is outstanding, and the one thing to do about it. */
const blockers: Record<string, [string, string]> = {
  judgment: ['Judgment payoff', 'Get the payoff figure from the judgment creditor'],
  hoa: ['HOA estoppel', 'Call the association for the estoppel letter'],
  name: ['Name affidavit', 'Send the seller the name affidavit to sign'],
  authority: ['Seller\'s signing papers', 'Ask the seller for the papers showing who can sign'],
  payoff: ['Mortgage payoff letter', 'Order the payoff letter from the seller\'s lender'],
  'new-mortgage': ['New loan papers', 'Ask the lender for the loan papers'],
  deed: ['Signed deed', 'Book the seller to sign the deed'],
  lien: ['Lien release', 'Get the payoff and release from the lien holder'],
  taxes: ['Property tax payment', 'Get the tax bill from the county'],
  price: ['Buyer\'s funds', 'Send the buyer wiring instructions'],
  premium: ['Title insurance fees', 'Add the fees to the settlement statement'],
  affidavit: ['Seller\'s affidavit', 'Send the seller the affidavit to sign'],
};
const unknown: [string, string] = ['A requirement to review', 'Read the requirement and decide who handles it'];

export type Risk = { file: File; label: Label; days: number; open: number; reason: string; action?: string };

/** How at risk one file is on the given day, from its days to closing and its open requirements. A file whose commitment is not read yet (no tasks) is watched: nothing is known to be clear, and nothing known to block. */
export const riskOf = (file: File, tasks: Task[] | undefined, today: Date): Risk => {
  const days = Math.round((Date.parse(file.closingDate) - Date.parse(today.toISOString().slice(0, 10))) / 864e5);
  const closing = `closing in ${days} ${days === 1 ? 'day' : 'days'}`;
  if (!tasks) return { file, label: 'watch', days, open: 1, reason: `Commitment not read yet, ${closing}`, action: 'Add the title commitment' };
  const open = tasks.filter(task => !task.done);
  const first = open[0];
  if (!first) return { file, label: 'on track', days, open: 0, reason: tasks.length ? `All ${tasks.length} ${tasks.length === 1 ? 'requirement' : 'requirements'} done, ${closing}` : `No requirements to clear, ${closing}` };
  const [blocker, action] = blockers[first.kind] ?? unknown;
  return { file, label: days <= atRiskWithin ? 'at risk' : 'watch', days, open: open.length, action, reason: `${blocker}${open.length > 1 ? ` and ${open.length - 1} more` : ''} still outstanding, ${closing}` };
};

/** Every file not yet closed, most at risk first: by label, then soonest closing, then most open; ties keep their order. */
export const rank = (files: File[], tasksOf: (file: File) => Task[] | undefined, today: Date): Risk[] => files
  .filter(file => file.status !== 'closed' && file.status !== 'recorded')
  .map(file => riskOf(file, tasksOf(file), today))
  .sort((a, b) => labels.indexOf(a.label) - labels.indexOf(b.label) || a.days - b.days || b.open - a.open);

/** The ranked files grouped by their closer (undefined for files with none), most at-risk files first; ties keep the order of each group's highest-ranked file, and each group keeps the ranking. */
export const byCloser = (ranked: Risk[]): { closer?: string; atRisk: number; risks: Risk[] }[] => Map.groupBy(ranked, risk => risk.file.closer)
  .entries().map(([closer, risks]) => ({ closer, atRisk: risks.filter(risk => risk.label === 'at risk').length, risks }))
  .toArray().sort((a, b) => b.atRisk - a.atRisk);
