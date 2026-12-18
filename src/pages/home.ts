import { type File, statuses, statusLabel } from '../files.ts';
import { date, escape, layout } from './layout.ts';

export const homePage = (files: File[]): string => layout('Clear to Close', `<h1>Clear to Close</h1>
<p>${files.length} files</p>
<ul class="files">
${files.map(file => `<li><a href="/files/${encodeURIComponent(file.id)}">${escape(file.property)}</a><span>${file.status === 'closed' || file.status === 'recorded' ? 'Closed' : 'Closes'} ${date(file.closingDate)} · ${statusLabel(file.status)}</span></li>`).join('\n')}
</ul>
<h2>What each status means</h2>
<dl>
${statuses.map(status => `<div class="row"><dt>${status.label}</dt><dd>${status.meaning}</dd></div>`).join('\n')}
</dl>`);
