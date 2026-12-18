import { type File, daysLeft, stepStates, today } from '../files.ts';
import { date, escape, layout } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

export const filePage = (file: File): string => {
  const finished = file.status === 'closed' || file.status === 'recorded';
  const dollars = (amount: number) => `$${amount.toLocaleString('en-US')}`;
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ...(file.lender ? [['Lender', file.lender] as [string, string]] : []),
    ['Price', dollars(file.price)],
    ...(file.earnestMoney === undefined ? [] : [['Earnest money', dollars(file.earnestMoney)] as [string, string]]),
    ['Closing', date(file.closingDate)],
  ];
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>${file.contingencies?.length ? `
<h2>Contingencies</h2>
<ul>
${[...file.contingencies].sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9')).map(contingency => {
  const { words, missed } = daysLeft(contingency.deadline, today());
  return `<li class="deadline"><span>${escape(contingency.name)} — ${contingency.deadline ? `due ${date(contingency.deadline)}` : words}</span>${contingency.deadline && !finished ? `<span class="${missed ? 'missed' : 'left'}">${words}</span>` : ''}</li>`;
}).join('\n')}
</ul>` : ''}
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>`);
};
