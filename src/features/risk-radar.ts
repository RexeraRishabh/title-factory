import { html, type Feature } from '../feature.ts';
import { labels, rank, type Risk } from '../risk.ts';
import { settledFiles, tasks } from '../store.ts';
import { escape, layout } from '../pages/layout.ts';

const rows = (ranked: Risk[]): string => `<ul class="files risks">
${ranked.map(risk => `<li><a href="/files/${encodeURIComponent(risk.file.id)}">${escape(risk.file.property)}</a> <em class="${risk.label.replace(' ', '-')}">${risk.label}</em>
<span>${risk.reason}</span>${risk.action ? `
<span>Next: ${risk.action}</span>` : ''}</li>`).join('\n')}
</ul>`;

/** Every open file, most at risk first, with what is blocking and the one next action; five show and the rest open under a count. */
const riskPage = (ranked: Risk[]): string => layout('Risk radar — Clear to Close', `<p><a href="/">All files</a></p>
<h1>Risk radar</h1>
<p>${labels.map(label => `${ranked.filter(risk => risk.label === label).length} ${label}`).join(' · ')}</p>
${rows(ranked.slice(0, 5))}
${ranked.length > 5 ? `<details>
<summary>Show all ${ranked.length} files</summary>
${rows(ranked.slice(5))}
</details>` : ''}`);

export const riskRadar: Feature = {
  name: 'Risk radar',
  routes: [{ method: 'GET', pattern: /^\/risk$/, example: '/risk', handle: (request, response) => html(response, 200, riskPage(rank(settledFiles(), file => tasks.get(file.id), new Date()))) }],
  styles: `
  .risks em { font-style: normal; font-size: 13px; padding: 1px 8px; border: 1px solid; border-radius: 999px; white-space: nowrap; }
  .risks .at-risk { color: var(--warn); }
  .risks .watch { color: var(--accent); }
  .risks .on-track { color: var(--done); }`,
};
