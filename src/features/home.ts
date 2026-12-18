import { type File, statuses, statusLabel } from '../files.ts';
import { type Feature, html } from '../feature.ts';
import { settledFiles } from '../store.ts';
import { date, escape, layout } from '../pages/layout.ts';

/** Closed and recorded files closed in the past; a closed file's status already says so. */
const when = (file: File): string => `${file.status === 'closed' ? '' : file.status === 'recorded' ? 'Closed ' : 'Closes '}${date(file.closingDate)}`;

const rows = (files: File[]): string => `<ul class="files">
${files.map(file => `<li><a href="/files/${encodeURIComponent(file.id)}">${escape(file.property)}</a><span>${when(file)} · ${statusLabel(file.status)}</span></li>`).join('\n')}
</ul>`;

/** The list shows five files; the rest open under a count. */
const homePage = (files: File[]): string => layout('Clear to Close', `<h1>Clear to Close</h1>
<p><a href="/files/new">New file from contract</a> · <a href="/risk">Risk radar</a></p>
${rows(files.slice(0, 5))}
${files.length > 5 ? `<details>
<summary>Show all ${files.length} files</summary>
${rows(files.slice(5))}
</details>` : ''}
<h2>What each status means</h2>
<dl>
${statuses.map(status => `<div class="row"><dt>${status.label}</dt><dd>${status.meaning}</dd></div>`).join('\n')}
</dl>`);

export const home: Feature = {
  name: 'Home',
  routes: [{ method: 'GET', pattern: /^\/$/, example: '/', handle: (request, response) => html(response, 200, homePage(settledFiles())) }],
};
