import { type File, statuses, statusLabel } from '../files.ts';
import { date, escape, layout } from './layout.ts';

export const homePage = (files: File[]): string => layout('Clear to Close', `<h1>Clear to Close</h1>
<p><a href="/files/new">New file from contract</a></p>
<ul class="files">
${files.map(file => `<li><a href="/files/${encodeURIComponent(file.id)}">${escape(file.property)}</a><span>Closes ${date(file.closingDate)} · ${statusLabel(file.status)}</span></li>`).join('\n')}
</ul>
<h2>What each status means</h2>
<dl>
${statuses.map(status => `<div class="row"><dt>${status.label}</dt><dd>${status.meaning}</dd></div>`).join('\n')}
</dl>`);
