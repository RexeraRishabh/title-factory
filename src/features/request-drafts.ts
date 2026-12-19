import { type Feature, redirect } from '../feature.ts';
import { today } from '../files.ts';
import { fileAt, tasks } from '../store.ts';
import type { Task } from '../tasks.ts';
import { requestFor } from '../requests.ts';
import { date, escape } from '../pages/layout.ts';

/** Whether a task's request has been sent and nothing has come back yet: no letter or estoppel added, and the task still open. */
const waiting = (task: Task): task is Task & { requestedOn: string } => !!task.requestedOn && !task.done && !task.payoff && !task.estoppels?.length;

const waitingWords = (task: Task & { requestedOn: string }) => `Requested on ${date(task.requestedOn)}, waiting for reply`;

/** Copies the draft beside the button as it now reads, edits included; without clipboard access it selects the text and copies that. */
const copy = `const box = this.closest('.request').querySelector('.draft'); const done = () => { this.textContent = 'Copied'; }; const select = () => { getSelection().selectAllChildren(box); document.execCommand('copy'); done(); }; navigator.clipboard ? navigator.clipboard.writeText(box.innerText).then(done, select) : select();`;

export const requestDrafts: Feature = {
  name: 'Request drafts',
  routes: [
    {
      method: 'POST', pattern: /^\/files\/([^/]+)\/tasks\/(\d+)\/request\/sent$/, example: '/files/1004/tasks/2/request/sent', handle: (request, response, match) => {
        const file = fileAt(match[1]!);
        const task = file && tasks.get(file.id)?.[Number(match[2])];
        if (!task || !requestFor(file, task)) return;
        task.requestedOn = today();
        redirect(response, `/files/${match[1]}`);
      },
    },
  ],
  /** Each request sent and not yet answered, at the top of the file page. */
  facts: ({ tasks }) => tasks.filter(waiting).map(task => [task.kind === 'payoff' ? 'Payoff request' : 'Estoppel request', waitingWords(task)]),
  /** On an open payoff or HOA task: whether its request is out, and a draft to edit, copy and mark as sent. */
  taskPart: ({ file, tasks, address }, task) => {
    const draft = !task.done && requestFor(file, task);
    if (!draft) return '';
    const number = tasks.indexOf(task);
    const label = escape(task.title);
    return `${waiting(task) ? `<p class="requested">${waitingWords(task)}</p>\n` : ''}<div class="request">
<button type="button" class="quiet" aria-label="Draft request: ${label}" aria-expanded="false" aria-controls="request-${number}" onclick="const box = document.getElementById('request-${number}'); box.hidden = !box.hidden; this.setAttribute('aria-expanded', !box.hidden);">Draft request</button>
<div id="request-${number}" hidden>
<p class="source">Check the draft, change what you need, then copy it into your email. Nothing is sent from here.</p>
<div class="draft" contenteditable="plaintext-only" role="textbox" aria-multiline="true" aria-label="Request to send: ${label}">${draft.split('\n').map(line => `<div>${line ? escape(line) : '<br>'}</div>`).join('')}</div>
<form method="post" action="${address}/tasks/${number}/request/sent" class="actions"><button type="button" aria-label="Copy request: ${label}" onclick="${escape(copy)}">Copy</button><button class="quiet" aria-label="Mark as sent: ${label}">Mark as sent</button></form>
</div>
</div>
`;
  },
  styles: `
  .requested { margin: 8px 0 0; font-weight: 600; color: var(--warn); }
  .request { margin: 8px 0 0; }
  .draft { margin: 8px 0 0; padding: 12px; border: 1px solid var(--line); border-radius: 6px; white-space: pre-wrap; overflow-wrap: anywhere; }`,
};
