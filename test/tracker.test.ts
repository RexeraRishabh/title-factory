import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import net from 'node:net';

const root = new URL('..', import.meta.url);

/** The app started through npm start on a free port; `stop` ends it. */
const start = async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  let ready = null;
  for (let tries = 0; !ready && tries < 100; tries++) ready = await fetch(origin).catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
  assert.ok(ready, 'the server answers');
  const get = async (path: string) => { const response = await fetch(origin + path); return { status: response.status, body: await response.text() }; };
  const post = (path: string, fields: Record<string, string>) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return fetch(origin + path, { method: 'POST', body, redirect: 'manual' });
  };
  return { get, post, stop: () => process.kill(-served.pid!) };
};

/** The share links on a file's page, by party. */
const links = (page: string): Record<string, { token: string; href: string }> =>
  Object.fromEntries([...page.matchAll(/href="(\/track\/([^"?]+)\?party=(\w+))"/g)].map(([, href, token, party]) => [party, { token: token!, href: href!.replaceAll('&amp;', '&') }]));

test('unit:tracker — each party\'s page shows only its own open tasks, never amounts, wording, controls or staff links', async () => {
  const app = await start();
  try {
    // File 1004 gets the sample commitment (buyer 1, lender 1, title 2, seller the rest) and a confirmed payoff.
    assert.equal((await app.post('/files/1004/commitment', { sample: '1' })).status, 303);
    const payoffAt = (await app.get('/files/1004')).body.match(/action="(\/files\/1004\/tasks\/\d+\/payoff)"/)![1]!;
    assert.equal((await app.post(payoffAt, { sample: '1' })).status, 303);
    assert.equal((await app.post(`${payoffAt}/confirm`, { amount: '187436.52', goodThrough: '2027-01-15', perDiem: '41.37' })).status, 303);
    const filePage = (await app.get('/files/1004')).body;
    assert.match(filePage, /\$187,436\.52/, 'the staff page holds the payoff the tracker must hide');

    const shared = links(filePage);
    assert.deepEqual(Object.keys(shared).sort(), ['agent', 'buyer', 'lender', 'seller']);
    const sources = [...filePage.matchAll(/From the commitment: <q>([^<]+)<\/q>/g)].map(match => match[1]!);
    assert.ok(sources.length >= 8, 'the file has its requirements');
    const titles = { buyer: 'The buyer must pay the purchase price', lender: 'The buyer&#39;s new loan papers must be signed and recorded', seller: 'The seller must sign the deed that transfers the home' };
    const sellerTitles = ['The seller&#39;s old mortgage must be paid off at closing', 'Property taxes that are due must be paid'];
    // What each party is told is still open with everyone else, as counts only.
    const others = {
      buyer: '6 items are still open with the seller, 1 with the lender and 2 with the title company.',
      lender: '6 items are still open with the seller, 1 with the buyer and 2 with the title company.',
      agent: '6 items are still open with the seller, 1 with the buyer, 1 with the lender and 2 with the title company.',
      seller: '1 item is still open with the buyer, 1 with the lender and 2 with the title company.',
    };
    const titleTitles = ['The title insurance fees must be paid', 'The homeowners association must confirm what is owed'];
    // A sentence from each party's explanations and what they are asked to send.
    const told = {
      buyer: ['Your money and loan funds must reach us before closing.', 'Send your closing funds by wire to the title company'],
      lender: ['You take the home as security for the new loan.', 'Send the loan papers and closing instructions to the title company.'],
      seller: ['You still owe money on a loan secured by the home.', 'Send your mortgage lender&#39;s name and your loan number to the title company.', 'You sign it at closing and we record it with the county.'],
    };

    for (const [party, { href }] of Object.entries(shared)) {
      const { status, body } = await app.get(href);
      assert.equal(status, 200, `${party} page answers`);
      assert.match(body, /9 Larkspur Court, Asheville, NC 28801/);
      assert.match(body, /What we need from you/);
      assert.ok(body.includes(others[party as keyof typeof others]), `${party} is told what is open with others`);
      assert.doesNotMatch(body, /Everything on this file is done|waiting on the title commitment/);
      assert.match(body, /Clearing issues — now/);
      for (const step of ['Opened', 'Title search', 'Commitment issued', 'Clear to close', 'Closed', 'Recorded']) assert.match(body, new RegExp(`${step} — (done|upcoming)`));
      assert.match(body, /<meta name="viewport" content="width=device-width, initial-scale=1">/, 'readable on a phone');
      assert.doesNotMatch(body, /\$|187,436|Payoff|41\.37/, `${party} sees no amounts`);
      for (const source of sources) assert.ok(!body.includes(source), `${party} sees no original wording: ${source}`);
      const sentForms = body.match(/<form method="post" action="\/track\/[0-9a-f]{32}\/tasks\/\d+\/sent\?party=\w+"><button aria-label="I&#39;ve sent this: [^"]+">I&#39;ve sent this<\/button><\/form>/g) ?? [];
      assert.equal(sentForms.length, party === 'agent' ? 0 : party === 'seller' ? 6 : 1, `${party} has one I've sent this button per item`);
      assert.doesNotMatch(sentForms.reduce((rest, form) => rest.replace(form, ''), body), /From the commitment|<form|<button|<input|<select|<a\b|href=/, `${party} sees no other controls and no links`);
      for (const title of sellerTitles) assert.equal(body.includes(title), party === 'seller', `${party} ${party === 'seller' ? 'sees' : 'does not see'} ${title}`);
      for (const title of titleTitles) assert.ok(!body.includes(title), `${party} does not see ${title}`);
      for (const [owner, title] of Object.entries(titles)) assert.equal(body.includes(title), owner === party, `${party} ${owner === party ? 'sees' : 'does not see'} ${title}`);
      // Under each item: what it means and what to send, said to this party, and only this party's.
      for (const [owner, lines] of Object.entries(told)) for (const line of lines) assert.equal(body.includes(line), owner === party, `${party} ${owner === party ? 'is' : 'is not'} told: ${line}`);
      const needs = body.split('What we need from you')[1]!.split('<h2>')[0]!;
      const items = needs.match(/<li>[\s\S]*?<\/li>/g) ?? [];
      assert.equal(items.length, party === 'agent' ? 0 : party === 'seller' ? 6 : 1, `${party} has one item per open task`);
      for (const item of items) {
        const [, explanation, send] = item.match(/^<li><span>[^<]+<\/span>\n<p>([^<]+)<\/p>\n<p>([^<]+)<\/p>\n<form [^\n]+<\/form><\/li>$/) ?? [];
        assert.ok(explanation && send, `${party} item has a title, an explanation and what to send: ${item}`);
        assert.match(send, /^Send .+ to the title company\b/, `${party} is told what to send and to whom`);
        assert.doesNotMatch(`${explanation} ${send}`, /\bthe (seller|buyer|lender|owner)\b/i, `${party} is spoken to, and no party is spoken about: ${explanation} ${send}`);
      }
    }
    // The seller's six tasks show five, and the sixth behind a count that expands, with no link.
    const sellerPage = (await app.get(shared.seller!.href)).body;
    const [first, rest] = sellerPage.split('<details>');
    assert.equal(first!.split('What we need from you')[1]!.match(/<li>/g)!.length, 5, 'the seller sees five tasks at first');
    assert.match(rest!, /^<summary>Show 1 more<\/summary>\n<ul class="needs">\n<li><span>[^<]+<\/span>\n<p>[^<]+<\/p>\n<p>[^<]+<\/p>\n<form [^\n]+<\/form><\/li>\n<\/ul>\n<\/details>/, 'the sixth is behind Show 1 more');
    assert.doesNotMatch((await app.get(shared.buyer!.href)).body, /<details>/, 'a short list has nothing to expand');
    // File 1008's seller owes every kind of lien: each is explained to them, naming no one else.
    const liens = (await app.get(links((await app.get('/files/1008')).body).seller!.href)).body;
    for (const line of ['Your homeowners association says dues or assessments went unpaid', 'A government agency says you owe unpaid taxes and filed a claim against everything you own',
      'were not paid for work or materials on your home', 'Someone has filed a claim against your home', 'A court has ordered you to pay a debt']) assert.ok(liens.includes(line), `the seller is told: ${line}`);
    const lienLines = [...liens.split('What we need from you')[1]!.split('<h2>Everyone else')[0]!.matchAll(/<p>([^<]+)<\/p>/g)].map(match => match[1]!);
    assert.equal(lienLines.length, 12, 'six items, each with an explanation and what to send');
    for (const line of lienLines) assert.doesNotMatch(line, /\bthe (seller|buyer|lender|owner)\b/i, `no party is spoken about: ${line}`);
    assert.match((await app.get(shared.agent!.href)).body, /Nothing is needed from you right now\./);
    assert.doesNotMatch((await app.get(shared.buyer!.href)).body, /Nothing is needed from you/);

    // Done tasks leave the list: marking the buyer's task done empties it.
    const buyerTask = filePage.match(/action="(\/files\/1004\/tasks\/\d+)\/done"><button class="quiet" aria-label="Mark done: The buyer must pay/)![1]!;
    assert.equal((await app.post(`${buyerTask}/done`, {})).status, 303);
    const done = (await app.get(shared.buyer!.href)).body;
    assert.match(done, /Nothing is needed from you right now\./);
    assert.ok(!done.includes(titles.buyer));
    assert.ok((await app.get(shared.seller!.href)).body.includes('1 item is still open with the lender and 2 with the title company.'), 'the seller no longer counts the buyer');

    // A wrong, missing or guessed token, or an unknown party, looks exactly like any unknown page.
    const unknown = await app.get('/no-such-page');
    assert.equal(unknown.status, 404);
    for (const path of [`/track/${randomBytes(16).toString('hex')}?party=buyer`, '/track/1004?party=buyer', '/track/?party=buyer', '/track?party=buyer', `/track/${shared.buyer!.token}x?party=buyer`, `/track/${shared.buyer!.token}?party=title`, `/track/${shared.buyer!.token}`]) {
      const answer = await app.get(path);
      assert.equal(answer.status, 404, `${path} is not found`);
      assert.equal(answer.body, unknown.body, `${path} reveals nothing`);
    }
  } finally {
    app.stop();
  }
});

test('unit:tracker — a file without a commitment says so, and only a file with nothing open says everything is done', async () => {
  const app = await start();
  try {
    // File 1004 has no commitment yet: no page may claim nothing is open.
    for (const [party, { href }] of Object.entries(links((await app.get('/files/1004')).body))) {
      const body = (await app.get(href)).body;
      assert.match(body, /We are still waiting on the title commitment\./, `${party} is told the commitment is awaited`);
      assert.doesNotMatch(body, /still open with|Everything on this file is done|nothing open|Nothing is open/, `${party} is not told nothing is open`);
    }
    // File 1001 has one open task, the seller's: the others are told its count, the seller sees it and that no one else has anything open.
    const open = links((await app.get('/files/1001')).body);
    for (const party of ['buyer', 'lender', 'agent']) {
      const body = (await app.get(open[party]!.href)).body;
      assert.match(body, /1 item is still open with the seller\./, `${party} is told the seller has one item`);
      assert.ok(!body.includes('Property taxes'), `${party} does not see the seller's task`);
    }
    const seller = (await app.get(open.seller!.href)).body;
    assert.match(seller, /<li><span>Property taxes that are due must be paid by [A-Z][a-z]{2} \d{1,2}, \d{4}\.<\/span>\n<p>Unpaid property taxes stay with the home even after you sell it\. [^<]+<\/p>\n<p>Send your latest property tax bill[^<]* to the title company\.<\/p>\n<form [^\n]+<\/form><\/li>/);
    assert.match(seller, /Nothing is open with anyone else\./);
    assert.doesNotMatch(seller, /Everything on this file is done|still open with/);
    // A closed file with no tasks on record is past its commitment: it says everything is done, not that it waits.
    for (const [party, { href }] of Object.entries(links((await app.get('/files/1009')).body))) {
      const body = (await app.get(href)).body;
      assert.match(body, /Everything on this file is done\./, `${party} on a closed file is told everything is done`);
      assert.doesNotMatch(body, /waiting on the title commitment/);
    }
    // File 1003 has every task done: only then does a page say everything is done.
    for (const [party, { href }] of Object.entries(links((await app.get('/files/1003')).body))) {
      const body = (await app.get(href)).body;
      assert.match(body, /Everything on this file is done\./, `${party} is told everything is done`);
      assert.match(body, /Nothing is needed from you right now\./);
      assert.doesNotMatch(body, /still open with|waiting on the title commitment/);
    }
  } finally {
    app.stop();
  }
});

test('unit:tracker — tokens are random 128-bit values, one per file, not derived from the file id', async () => {
  const first = await start();
  let before: string;
  try {
    const page = (await first.get('/files/1001')).body;
    const shared = links(page);
    const tokens = new Set(Object.values(shared).map(each => each.token));
    assert.equal(tokens.size, 1, 'one token per file, shared by its four links');
    before = [...tokens][0]!;
    assert.match(before, /^[0-9a-f]{32}$/, '128 bits as 32 hex digits');
    assert.ok(!before.includes('1001'));
    assert.equal(links((await first.get('/files/1001')).body).buyer!.token, before, 'the file keeps its token');
    assert.notEqual(links((await first.get('/files/1002')).body).buyer!.token, before, 'each file has its own');
  } finally {
    first.stop();
  }
  const second = await start();
  try {
    assert.notEqual(links((await second.get('/files/1001')).body).buyer!.token, before, 'the same file gets a fresh random token');
  } finally {
    second.stop();
  }
});

test('unit:tracker — a party marks only its own open item as sent, through its own link; the closer sees it on the task until marking it done', async () => {
  const app = await start();
  try {
    assert.equal((await app.post('/files/1004/commitment', { sample: '1' })).status, 303);
    const filePage = async () => (await app.get('/files/1004')).body;
    const before = await filePage();
    const shared = links(before);
    const token = shared.buyer!.token;
    const taskAt = (page: string, title: string) => page.match(new RegExp(`action="/files/1004/tasks/(\\d+)/(?:done|reopen)"><button class="quiet" aria-label="(?:Mark done|Reopen): ${title}`))![1]!;
    const buyerTask = taskAt(before, 'The buyer must pay');
    const sellerTask = taskAt(before, 'The seller must sign the deed');
    const pages = async () => ({ file: await filePage(), buyer: (await app.get(shared.buyer!.href)).body, seller: (await app.get(shared.seller!.href)).body, agent: (await app.get(shared.agent!.href)).body });
    const untouched = await pages();
    assert.match(untouched.buyer, new RegExp(`action="/track/${token}/tasks/${buyerTask}/sent\\?party=buyer"><button aria-label="I&#39;ve sent this: The buyer must pay the purchase price">`));
    assert.doesNotMatch(untouched.file, /says they sent this/);

    // A wrong token, another file's token, another party's item, a party that owns nothing, no party or an unknown party: not found, and nothing changes.
    const otherFile = links((await app.get('/files/1001')).body).buyer!.token;
    const unknown = (await app.get('/no-such-page')).body;
    for (const path of [`/track/${randomBytes(16).toString('hex')}/tasks/${buyerTask}/sent?party=buyer`, `/track/${otherFile}/tasks/${buyerTask}/sent?party=buyer`,
      `/track/${token}/tasks/${sellerTask}/sent?party=buyer`, `/track/${token}/tasks/${buyerTask}/sent?party=seller`, `/track/${token}/tasks/${buyerTask}/sent?party=lender`,
      `/track/${token}/tasks/${buyerTask}/sent?party=agent`, `/track/${token}/tasks/${buyerTask}/sent?party=title`, `/track/${token}/tasks/${buyerTask}/sent`, `/track/${token}/tasks/99/sent?party=buyer`]) {
      const answer = await app.post(path, {});
      assert.equal(answer.status, 404, `${path} is not found`);
      assert.equal(await answer.text(), unknown, `${path} reveals nothing`);
    }
    assert.deepEqual(await pages(), untouched, 'no refused mark changed any page');

    // The buyer marks their item through their own link: it says when, its button is gone, and the closer sees it on the still-open task.
    const sent = await app.post(`/track/${token}/tasks/${buyerTask}/sent?party=buyer`, {});
    assert.equal(sent.status, 303);
    assert.equal(sent.headers.get('location'), `/track/${token}?party=buyer`);
    const marked = await pages();
    assert.match(marked.buyer, /<p class="sent">You told us you sent this on [A-Z][a-z]{2} \d{1,2}, \d{4}\.<\/p><\/li>/);
    assert.doesNotMatch(marked.buyer, /I&#39;ve sent this/, 'the buyer\'s button is gone');
    assert.match(marked.buyer, /The buyer must pay the purchase price/, 'the item stays on the buyer\'s page');
    const on = marked.buyer.match(/You told us you sent this on ([^.]+)\./)![1]!;
    const task = marked.file.split(`action="/files/1004/tasks/${buyerTask}/`)[0]!.split('<li').at(-1)!;
    assert.ok(task.includes(`<p class="sent">The buyer says they sent this on ${on}.</p>`), 'the file page shows it on the buyer\'s task');
    assert.match(marked.file, new RegExp(`action="/files/1004/tasks/${buyerTask}/done"><button class="quiet" aria-label="Mark done: The buyer must pay`), 'the task is still open');
    assert.equal(marked.file.match(/says they sent this/g)!.length, 1, 'only that task says so');
    const fold = (page: string) => page.split('things still block closing')[1]!.split('<h2>')[0]!.match(/<details( open)?><summary>Show \d+ more<\/summary>[\s\S]*$/)!;
    assert.ok(fold(untouched.file)[0].includes(`tasks/${buyerTask}/done"`) && !fold(untouched.file)[1], 'the buyer\'s task starts behind the closed fold');
    assert.equal(fold(marked.file)[1], ' open', 'the fold opens so the closer sees the note');
    assert.equal(marked.seller, untouched.seller, 'the seller\'s page is unchanged');
    assert.equal(marked.agent, untouched.agent, 'the agent\'s count is unchanged');
    assert.equal((await app.post(`/track/${token}/tasks/${buyerTask}/sent?party=buyer`, {})).status, 404, 'an item already marked is not marked again');

    // The closer marks it done: it leaves the buyer's page and the note leaves the file page. Reopened, the buyer can mark it again.
    assert.equal((await app.post(`/files/1004/tasks/${buyerTask}/done`, {})).status, 303);
    const done = await pages();
    assert.match(done.buyer, /Nothing is needed from you right now\./);
    assert.doesNotMatch(done.file, /says they sent this/);
    assert.equal((await app.post(`/track/${token}/tasks/${buyerTask}/sent?party=buyer`, {})).status, 404, 'a done item cannot be marked');
    assert.equal((await app.post(`/files/1004/tasks/${buyerTask}/reopen`, {})).status, 303);
    assert.deepEqual(await pages(), untouched, 'reopened, the item asks the buyer again');
  } finally {
    app.stop();
  }
});
