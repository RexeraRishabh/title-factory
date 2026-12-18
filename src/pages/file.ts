import type { File } from '../files.ts';
import type { Task } from '../tasks.ts';
import type { FilePage } from '../feature.ts';
import { features } from '../features/index.ts';
import { date, escape, layout } from './layout.ts';

/** A file's page at `address`: the property and its facts, then each feature's section. `tasks` is in list order, which is also each task's number in its addresses; `problem` names why a document just added changed nothing. */
export const filePage = (file: File, tasks: Task[] = [], address: string, problem?: string): string => {
  const page: FilePage = { file, tasks, address, problem };
  const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ...(file.lender ? [['Lender', file.lender] as [string, string]] : []),
    ['Price', dollars(file.price)],
    ...(file.earnestMoney === undefined ? [] : [['Earnest money', dollars(file.earnestMoney)] as [string, string]]),
    ['Closing', date(file.closingDate)],
    ...features.flatMap(feature => feature.facts?.(page) ?? []),
  ];
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>${features.map(feature => feature.fileSection?.(page) ?? '').join('')}`);
};
