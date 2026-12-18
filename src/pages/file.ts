import { type File, stepStates } from '../files.ts';
import { date, escape, layout } from './layout.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

export const filePage = (file: File): string => {
  const facts: [string, string][] = [
    ['Buyer', file.buyer],
    ['Seller', file.seller],
    ['Lender', file.lender],
    ['Price', `$${file.price.toLocaleString('en-US')}`],
    ['Closing', date(file.closingDate)],
  ];
  return layout(`${file.property} — Clear to Close`, `<p><a href="/">All files</a></p>
<h1>${escape(file.property)}</h1>
<dl class="facts">
${facts.map(([name, value]) => `<div class="row"><dt>${name}</dt><dd>${escape(value)}</dd></div>`).join('\n')}
</dl>
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>`);
};
