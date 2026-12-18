import { randomBytes } from 'node:crypto';
import { statuses, stepStates, type File } from '../files.ts';
import { type Feature, html } from '../feature.ts';
import { settledFiles, tasks } from '../store.ts';
import type { Owner, Task } from '../tasks.ts';
import { date, escape, layout } from '../pages/layout.ts';

/** The parties a file can be shared with, as the page names them. The agent owns no tasks, so their list is empty. */
const parties = { seller: 'seller', buyer: 'buyer', lender: 'lender', agent: 'agent' } as const;
type Party = keyof typeof parties;

/** Every task owner as the count line names them, in the order it lists them. */
const holders: Record<Owner, string> = { seller: 'the seller', buyer: 'the buyer', lender: 'the lender', title: 'the title company' };

/** One plain line on how many items everyone but the party still has open, without their details. */
const othersLine = (open: Task[], party: Party, read: boolean): string => {
  if (!read) return 'We are still waiting on the title commitment.';
  if (!open.length) return 'Everything on this file is done.';
  const counts = (Object.keys(holders) as Owner[]).filter(owner => owner !== party)
    .map(owner => [holders[owner], open.filter(task => task.owner === owner).length] as const).filter(([, count]) => count);
  if (!counts.length) return 'Nothing is open with anyone else.';
  const parts = counts.map(([holder, count], index) => index ? `${count} with ${holder}` : `${count} ${count === 1 ? 'item is' : 'items are'} still open with ${holder}`);
  return `${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`;
};

/** Each file's share token by file id: 128 random bits, made the first time the file page shows its links. */
const tokens = new Map<string, string>();
const tokenFor = (file: File): string => {
  if (!tokens.has(file.id)) tokens.set(file.id, randomBytes(16).toString('hex'));
  return tokens.get(file.id)!;
};

/** One of a party's open tasks as a plain sentence. */
const need = (task: Task): string => `<li>${escape(task.title)} by ${date(task.due)}.</li>`;

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

/** A party's read-only page: where the file stands, what is needed from them, and how many items everyone else still has open. */
const trackerPage = (file: File, party: Party): string => {
  const open = (tasks.get(file.id) ?? []).filter(task => !task.done);
  /** A commitment was read once the file holds a task list, even an empty one, or has been cleared past it. */
  const read = tasks.has(file.id) || statuses.findIndex(status => status.id === file.status) > statuses.findIndex(status => status.id === 'curative');
  const theirs = open.filter(task => task.owner === party);
  const current = statuses.find(status => status.id === file.status)!;
  return layout(`${file.property} — closing status`, `<p class="for">Closing status for the ${parties[party]}</p>
<h1>${escape(file.property)}</h1>
<p>Closing ${date(file.closingDate)}. ${current.meaning}</p>
<h2>What we need from you</h2>
${theirs.length ? `<ul>
${theirs.slice(0, 5).map(need).join('\n')}
</ul>${theirs.length > 5 ? `
<details><summary>Show ${theirs.length - 5} more</summary>
<ul>
${theirs.slice(5).map(need).join('\n')}
</ul>
</details>` : ''}` : '<p>Nothing is needed from you right now.</p>'}
<h2>Everyone else</h2>
<p>${othersLine(open, party, read)}</p>
<h2>Progress</h2>
<ol>
${stepStates(file.status).map(step => `<li class="${step.state}">${step.label} — ${stateWords[step.state]}</li>`).join('\n')}
</ol>`);
};

export const clientTracker: Feature = {
  name: 'Client tracker',
  routes: [
    {
      method: 'GET', pattern: /^\/track\/([0-9a-f]{32})$/, example: `/track/${'0'.repeat(32)}`, handle: (request, response, match, query) => {
        const party = query.get('party');
        const id = [...tokens].find(([, token]) => token === match[1])?.[0];
        const file = id === undefined ? undefined : settledFiles().find(file => file.id === id);
        if (file && party && Object.hasOwn(parties, party)) html(response, 200, trackerPage(file, party as Party));
      },
    },
  ],
  /** One read-only status link per party, to send them. */
  fileSection: ({ file }) => `<h2>Share status</h2>
<p>Each link shows that party where the file stands and only what is needed from them.</p>
<ul class="share">
${(Object.keys(parties) as Party[]).map(party => `<li><a href="/track/${tokenFor(file)}?party=${party}">${parties[party][0]!.toUpperCase()}${parties[party].slice(1)}'s page</a></li>`).join('\n')}
</ul>`,
  styles: `
  .for { margin: 0 0 4px; color: var(--quiet); }
  .share a { overflow-wrap: anywhere; }`,
};
