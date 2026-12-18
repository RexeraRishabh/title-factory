import { type File, stepStates } from '../files.ts';
import { date, escape, layout } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

export const filePage = (file: File): string => {
  const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ...(file.lender ? [['Lender', file.lender] as [string, string]] : []),
    ['Price', dollars(file.price)],
    ...(file.earnestMoney === undefined ? [] : [['Earnest money', dollars(file.earnestMoney)] as [string, string]]),
    ['Closing', date(file.closingDate)],
  ];
  const seconds = file.contractAddedAt && file.confirmedAt ? Math.floor((Date.parse(file.confirmedAt) - Date.parse(file.contractAddedAt)) / 1000) : undefined;
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>${file.contingencies?.length ? `
<h2>Contingencies</h2>
<ul>
${file.contingencies.map(contingency => `<li>${escape(contingency.name)} — ${contingency.deadline ? `due ${date(contingency.deadline)}` : 'no deadline'}</li>`).join('\n')}
</ul>` : ''}${seconds === undefined ? '' : `
<p>Created from contract in ${Math.floor(seconds / 60)} min ${seconds % 60} s</p>`}
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>`);
};
