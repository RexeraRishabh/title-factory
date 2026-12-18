import { labels, type Risk } from '../risk.ts';
import { escape, layout } from './layout.ts';

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** Every open file, most at risk first, with what is blocking and the one next action. */
export const riskPage = (ranked: Risk[]): string => layout('Risk radar — Clear to Close', `<p><a href="/">All files</a></p>
<h1>Risk radar</h1>
<p>${labels.map(label => `${ranked.filter(risk => risk.label === label).length} ${label}`).join(' · ')}</p>
<ul class="files risks">
${ranked.map(risk => `<li><a href="/files/${encodeURIComponent(risk.file.id)}">${escape(risk.file.property)}</a> <em class="${risk.label.replace(' ', '-')}">${risk.label}</em>
<span>${risk.reason ?? `Nothing outstanding, closing in ${days(risk.days)}`}</span>${risk.action ? `
<span>Next: ${risk.action}</span>` : ''}</li>`).join('\n')}
</ul>`);
