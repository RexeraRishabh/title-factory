import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import net from 'node:net';
import { pdfText } from '../src/read/pdf.ts';
import { readCommitment, requirementFor } from '../src/read/commitment.ts';
import { lienOf } from '../src/liens.ts';

const root = new URL('..', import.meta.url);
const seeds: Record<string, { source: string }[]> = JSON.parse(readFileSync(new URL('data/tasks.json', root), 'utf8'));
const decode = (text: string) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))).replaceAll('&amp;', '&');

/** Every requirement on the sample commitments: the seeded files' and the two sample PDFs'. */
const sampleRequirements = async () => [
  ...Object.values(seeds).flat().map(seed => requirementFor(seed.source)),
  ...(await Promise.all(['maple-street', 'harbor-view'].map(async name => readCommitment(await pdfText(readFileSync(new URL(`data/samples/commitment/${name}.pdf`, root))))!))).flat(),
];

test('unit:liens — the sample commitments list four kinds of lien or judgment, each with its own explanation and clearing step', async () => {
  const liens = (await sampleRequirements()).filter(requirement => requirement.kind === 'judgment' || requirement.kind === 'lien');
  const byKind = new Map<string, { title: string; explanation: string; step: string }>();
  for (const requirement of liens) {
    const lien = lienOf(requirement.source);
    assert.ok(lien.creditor && lien.amount && lien.reference, `creditor, amount and recording reference are read from ${JSON.stringify(requirement.source)}`);
    if (!lien.kind) continue;
    assert.equal(requirement.explanation, lien.kind.explanation, `the task explains what a ${lien.kind.name} is`);
    assert.equal(requirement.title, lien.kind.title, `the task is titled as a ${lien.kind.name}`);
    byKind.set(lien.kind.name, { title: lien.kind.title, explanation: lien.kind.explanation, step: lien.kind.step });
  }
  for (const kind of ['money judgment', "mechanic's lien", 'HOA assessment lien', 'tax lien']) assert.ok(byKind.has(kind), `the samples list a ${kind}`);
  const kinds = [...byKind.values()];
  assert.equal(new Set(kinds.map(kind => kind.title)).size, kinds.length, 'each kind has its own title');
  assert.equal(new Set(kinds.map(kind => kind.explanation)).size, kinds.length, 'each kind has its own explanation');
  assert.equal(new Set(kinds.map(kind => kind.step)).size, kinds.length, 'each kind has its own clearing step');

  assert.deepEqual(lienOf('Release of the Claim of Lien filed by Tri-County Roofing, Inc. in the amount of $6,250.00, recorded in Official Records Book 26102, Page 344, Public Records of Hillsborough County, Florida.'),
    { creditor: 'Tri-County Roofing, Inc.', amount: '$6,250.00', reference: 'Official Records Book 26102, Page 344', kind: lienOf('Claim of Lien').kind });
  const judgment = lienOf('Satisfaction of the Judgment in favor of Capital City Collections, Inc. against Harold Pruitt, in the amount of $8,412.77, entered March 3, 2023 in Case No. 22-CV-4471, Franklin County Court of Common Pleas.');
  assert.deepEqual([judgment.creditor, judgment.amount, judgment.reference, judgment.kind?.name], ['Capital City Collections, Inc.', '$8,412.77', 'Case No. 22-CV-4471', 'money judgment']);
});

test('unit:liens — on the file page each lien shows its creditor, amount, reference and clearing step, and a kind not in the lookup keeps its wording and is marked Needs review', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    let page = '';
    for (let tries = 0; !page && tries < 100; tries++) page = await fetch(`http://127.0.0.1:${port}/files/1008`).then(response => response.text(), () => new Promise<string>(resolve => setTimeout(resolve, 100, '')));
    const items = [...page.matchAll(/<li class="task">([\s\S]*?)<\/li>/g)].map(match => decode(match[1]!));
    const liens = seeds['1008']!.map(seed => seed.source).filter(source => /lien|judgment/i.test(source));
    assert.ok(liens.length >= 5, 'file 1008 lists its liens and judgment');
    for (const source of liens) {
      const item = items.find(each => each.includes(source));
      assert.ok(item, `the task with ${JSON.stringify(source)} is on the page`);
      const lien = lienOf(source);
      const facts = `Creditor: ${lien.creditor} · Amount: ${lien.amount} · Recorded: ${lien.reference}`;
      if (lien.kind) {
        assert.ok(item.includes(facts), `its creditor, amount and reference show: ${item}`);
        assert.ok(item.includes(`<p>${lien.kind.explanation}</p>`) && item.includes(`To clear it: ${lien.kind.step}`), `a ${lien.kind.name} explains itself and the step to clear it`);
        assert.ok(!item.includes('Needs review'));
        assert.ok(item.includes(`${lien.kind.title}</strong>`), `a ${lien.kind.name} is titled by its kind`);
        assert.ok(item.includes(`<details class="source"><summary>From the commitment</summary><q>${source}</q></details>`), 'its wording waits behind a summary, so no fact shows twice');
      } else {
        assert.ok(item.includes('Needs review') && !item.includes('To clear it:'), 'a kind not in the lookup is marked Needs review, with no made-up step');
        assert.ok(item.includes(`<span>From the commitment: <q>${source}</q></span>`), 'and its original wording stays in view');
        assert.ok(!item.includes('Creditor:'), 'the wording in view already names the creditor, amount and reference, so they are not repeated');
      }
    }
    assert.ok(liens.some(source => !lienOf(source).kind), 'one lien on the file is of a kind not in the lookup');
  } finally {
    process.kill(-served.pid!);
  }
});
