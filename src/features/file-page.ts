import { statuses, stepStates } from '../files.ts';
import { type Feature, formOf, html, redirect } from '../feature.ts';
import { filePage } from '../pages/file.ts';
import { fileAt, settledFiles, tasks } from '../store.ts';

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

export const filePageFeature: Feature = {
  name: 'File page',
  routes: [
    {
      method: 'GET', pattern: /^\/files\/(\d+)$/, example: '/files/1001', handle: (request, response, match, query) => {
        settledFiles();
        const file = fileAt(match[1]!);
        if (file) html(response, 200, filePage(file, tasks.get(file.id), match[0], query.get('problem') ?? undefined));
      },
    },
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/status$/, example: '/files/1002/status', handle: async (request, response, match) => {
        const file = fileAt(match[1]!);
        if (!file) return;
        const wanted = (await formOf(request)).get('status');
        const chosen = statuses.find(status => status.id === wanted);
        if (chosen) file.status = chosen.id;
        redirect(response, `/files/${match[1]}`);
      },
    },
  ],
  /** The seven steps with the current one marked, and the status set by hand. */
  fileSection: ({ file, tasks, address }) => `<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>
<form method="post" action="${address}/status">
<div class="field"><label for="status">Set status by hand</label><select id="status" name="status">
${statuses.map(status => `<option value="${status.id}"${status.id === file.status ? ' selected' : ''}>${status.label}</option>`).join('\n')}
</select></div>${tasks.length ? `
<p class="source">Between Clearing issues and Clear to close the file follows its requirements. Closed and Recorded stay as set.</p>` : ''}
<p class="actions"><button class="quiet">Set status</button></p>
</form>`,
  styles: `
  .done { color: var(--done); }
  .current { font-weight: 600; }
  .upcoming { color: var(--quiet); }`,
};
