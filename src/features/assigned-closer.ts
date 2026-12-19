import { closers } from '../files.ts';
import { type Feature, formOf, redirect } from '../feature.ts';
import { fileAt } from '../store.ts';
import { escape } from '../pages/layout.ts';

export const assignedCloser: Feature = {
  name: 'Assigned closer',
  routes: [{
    method: 'POST', pattern: /^\/files\/([^/]+)\/closer$/, example: '/files/1001/closer', handle: async (request, response, match) => {
      const file = fileAt(match[1]!);
      if (!file) return;
      const chosen = String((await formOf(request)).get('closer') ?? '');
      if (closers.includes(chosen)) file.closer = chosen;
      else if (!chosen) delete file.closer;
      redirect(response, `/files/${match[1]}`);
    },
  }],
  /** Right under the facts: the closer as one more fact, and beside it one button for each other closer and one to unassign. */
  fileSection: ({ file, address }) => `
<dl class="facts"><div class="row"><dt>Closer</dt><dd>${escape(file.closer ?? 'Unassigned')}</dd></div></dl>
<details class="closer"><summary>Change closer</summary>
<form method="post" action="${address}/closer"><p class="actions">
${closers.filter(closer => closer !== file.closer).map(closer => `<button class="quiet" name="closer" value="${escape(closer)}">${escape(closer)}</button>`).join('\n')}${file.closer ? `
<button class="quiet" name="closer" value="">Unassign</button>` : ''}
</p></form>
</details>`,
  styles: `
  .closer, .closer summary { border-top: 0; }
  .closer summary { padding: 0 0 12px; }
  .closer .actions { margin: 0 0 12px; }`,
};
