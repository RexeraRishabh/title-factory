import { randomBytes } from 'node:crypto';
import { statuses, stepStates, type File } from '../files.ts';
import { type Feature, html } from '../feature.ts';
import { settledFiles, tasks } from '../store.ts';
import { date, escape, layout } from '../pages/layout.ts';

/** The parties a file can be shared with, as the page names them. The agent owns no tasks, so their list is empty. */
const parties = { buyer: 'buyer', lender: 'lender', agent: 'agent' } as const;
type Party = keyof typeof parties;

/** Each file's share token by file id: 128 random bits, made the first time the file page shows its links. */
const tokens = new Map<string, string>();
const tokenFor = (file: File): string => {
  if (!tokens.has(file.id)) tokens.set(file.id, randomBytes(16).toString('hex'));
  return tokens.get(file.id)!;
};

const stateWords = { done: 'done', current: 'now', upcoming: 'upcoming' };

/** A party's read-only page: where the file stands, what is needed from them, and how much the title company still has open. */
const trackerPage = (file: File, party: Party): string => {
  const open = (tasks.get(file.id) ?? []).filter(task => !task.done);
  const theirs = open.filter(task => task.owner === party);
  const ours = open.filter(task => task.owner === 'title').length;
  const current = statuses.find(status => status.id === file.status)!;
  return layout(`${file.property} — closing status`, `<p class="for">Closing status for the ${parties[party]}</p>
<h1>${escape(file.property)}</h1>
<p>Closing ${date(file.closingDate)}. ${current.meaning}</p>
<h2>What we need from you</h2>
${theirs.length ? `<ul>
${theirs.map(task => `<li>${escape(task.title)} by ${date(task.due)}.</li>`).join('\n')}
</ul>` : '<p>Nothing is needed from you right now.</p>'}
<p>${ours ? `The title company is working on ${ours} ${ours === 1 ? 'item' : 'items'}.` : 'The title company has nothing open.'}</p>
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
