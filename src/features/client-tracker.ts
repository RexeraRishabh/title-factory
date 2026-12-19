import { randomBytes } from 'node:crypto';
import { statuses, stepStates, today, type File } from '../files.ts';
import { type Feature, html, redirect } from '../feature.ts';
import { knownLien } from '../liens.ts';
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

/** What each kind of lien means, said to the seller who owes it, by the lien lookup's kind name. */
const yourLiens: Record<string, string> = {
  'money judgment': 'A court has ordered you to pay a debt, and that debt attaches to the home. It must be paid, usually from the sale money, before the home can change hands.',
  'HOA assessment lien': 'Your homeowners association says dues or assessments went unpaid and filed a claim against the home. The claim stays with the home until it is paid and released.',
  'tax lien': 'A government agency says you owe unpaid taxes and filed a claim against everything you own, this home included. It must be paid and released before the home can change hands.',
  "mechanic's lien": 'A contractor or supplier says they were not paid for work or materials on your home and filed a claim against it. The claim stays with the home until it is paid and released.',
};

/** What each kind of task a party owns means, said to that party, and the one thing they send and to whom. */
const yours: Record<string, { explanation?: string; send: string }> = {
  judgment: { explanation: 'A court has ordered you to pay a debt, and that debt attaches to the home. It must be paid, usually from the sale money, before the home can change hands.',
    send: 'Send any papers you have about the judgment, such as a payoff letter or proof it was paid, to the title company.' },
  lien: { explanation: 'Someone has filed a claim against your home for money they say they are owed. It must be paid or settled and a release recorded before the home can change hands.',
    send: 'Send any papers you have about the lien, such as a payoff letter or a recorded release, to the title company.' },
  name: { explanation: 'The public records show your name in more than one way. You sign a sworn statement saying whether the names are the same person, so we know which records apply to this sale.',
    send: 'Send the signed sworn statement about your name to the title company.' },
  authority: { explanation: 'You are selling through a company or trust, not as a person. We need its papers showing it can sell the home and who is allowed to sign for it.',
    send: 'Send the papers that show who may sign for your company or trust, such as its operating agreement or trust certificate, to the title company.' },
  payoff: { explanation: 'You still owe money on a loan secured by the home. We get the payoff amount from your lender and pay it from the sale money, so the loan is cleared at closing.',
    send: 'Send your mortgage lender\'s name and your loan number to the title company.' },
  deed: { explanation: 'The deed is the paper that transfers your ownership of the home. You sign it at closing and we record it with the county.',
    send: 'Send a copy of your photo ID to the title company so the deed is prepared in your exact name.' },
  taxes: { explanation: 'Unpaid property taxes stay with the home even after you sell it. Taxes due now must be paid at or before closing.',
    send: 'Send your latest property tax bill, or a receipt if you have already paid it, to the title company.' },
  affidavit: { explanation: 'You confirm in writing that no one else lives in or claims the home and that no work on it is unpaid. This protects the sale from claims that are not yet in the records.',
    send: 'Send the signed affidavit to the title company.' },
  price: { explanation: 'The policy can only be issued once the home is paid for. Your money and loan funds must reach us before closing.',
    send: 'Send your closing funds by wire to the title company, after calling us to confirm the wiring details.' },
  'new-mortgage': { explanation: 'You take the home as security for the new loan. You send the loan papers, they are signed at closing, and we record them.',
    send: 'Send the loan papers and closing instructions to the title company.' },
};

/** One of a party's open tasks as a plain sentence, then what it means and what to send, then when they told us they sent it or a button to say so. */
const need = (file: File, party: Party) => (task: Task): string => {
  const told = yours[task.kind];
  const lien = knownLien(task);
  const label = escape(task.title);
  return `<li><span>${label} by ${date(task.due)}.</span>
<p>${escape((lien && yourLiens[lien.name]) ?? told?.explanation ?? task.explanation)}</p>
<p>${escape(told?.send ?? 'Send what this item asks for to the title company.')}</p>
${task.sentOn ? `<p class="sent">You told us you sent this on ${date(task.sentOn)}.</p>`
    : `<form method="post" action="/track/${tokenFor(file)}/tasks/${tasks.get(file.id)!.indexOf(task)}/sent?party=${party}"><button aria-label="I&#39;ve sent this: ${label}">I&#39;ve sent this</button></form>`}</li>`;
};

/** The file and party a status link names, when its token and party are real. */
const linked = (token: string, party: string | null): { file: File; party: Party } | undefined => {
  const id = [...tokens].find(([, each]) => each === token)?.[0];
  const file = id === undefined ? undefined : settledFiles().find(file => file.id === id);
  return file && party && Object.hasOwn(parties, party) ? { file, party: party as Party } : undefined;
};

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
${theirs.length ? `<ul class="needs">
${theirs.slice(0, 5).map(need(file, party)).join('\n')}
</ul>${theirs.length > 5 ? `
<details><summary>Show ${theirs.length - 5} more</summary>
<ul class="needs">
${theirs.slice(5).map(need(file, party)).join('\n')}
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
        const link = linked(match[1]!, query.get('party'));
        if (link) html(response, 200, trackerPage(link.file, link.party));
      },
    },
    {
      /** A party says they sent one of their own open items; the task stays open for the closer to confirm. */
      method: 'POST', pattern: /^\/track\/([0-9a-f]{32})\/tasks\/(\d+)\/sent$/, example: `/track/${'0'.repeat(32)}/tasks/0/sent`, handle: (request, response, match, query) => {
        const link = linked(match[1]!, query.get('party'));
        const task = link && tasks.get(link.file.id)?.[Number(match[2])];
        if (!task || task.owner !== link.party || task.done || task.sentOn) return;
        task.sentOn = today();
        redirect(response, `/track/${match[1]}?party=${link.party}`);
      },
    },
  ],
  /** On an open task its owner marked as sent, who says so and when. */
  taskPart: (_page, task) => task.sentOn && !task.done ? `<p class="sent">${holders[task.owner][0]!.toUpperCase()}${holders[task.owner].slice(1)} says they sent this on ${date(task.sentOn)}.</p>\n` : '',
  /** One read-only status link per party, to send them. */
  fileSection: ({ file }) => `<h2>Share status</h2>
<p>Each link shows that party where the file stands and only what is needed from them.</p>
<ul class="share">
${(Object.keys(parties) as Party[]).map(party => `<li><a href="/track/${tokenFor(file)}?party=${party}">${parties[party][0]!.toUpperCase()}${parties[party].slice(1)}'s page</a></li>`).join('\n')}
</ul>`,
  styles: `
  .for { margin: 0 0 4px; color: var(--quiet); }
  .share a { overflow-wrap: anywhere; }
  .needs li { margin-bottom: 12px; }
  .needs li p { margin: 4px 0 0; }
  .needs form { margin: 8px 0 0; }
  .sent { margin: 8px 0 0; font-weight: 600; }`,
};
