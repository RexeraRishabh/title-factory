import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import net from 'node:net';

const root = join(import.meta.dirname, '..');
const decode = text => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))).replace(/&amp;/g, '&');
const confirmLabel = /^Confirm (estoppel|as )/;

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(error => (error ? reject(error) : resolve(port)));
  });
});

/** Every estoppel confirm label (accessible name and visible text) the HOA estoppel feature renders for both sample estoppels, read from the running app. */
const renderedLabels = async () => {
  const port = await freePort();
  const served = spawn('npm start', { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  const origin = `http://127.0.0.1:${port}`;
  const get = async path => decode(await (await fetch(origin + path)).text());
  const post = async (path, fields) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return (await fetch(origin + path, { method: 'POST', body, redirect: 'manual' })).status;
  };
  try {
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    const file = '/files/1004';
    assert.equal(await post(`${file}/commitment`, { sample: '1' }), 303);
    const hoa = (await get(file)).match(/action="(\/files\/[^/]+\/tasks\/\d+\/estoppel)"/)[1];
    assert.equal(await post(hoa, { sample: 'sub' }), 303);
    assert.equal(await post(hoa, { sample: 'master' }), 303);
    const page = await get(file);
    const sections = [...page.matchAll(/<section class="estoppel">([\s\S]*?)<\/section>/g)].map(([, part]) => part);
    assert.equal(sections.length, 2, 'both sample estoppels are on the HOA task');
    return new Set(sections.flatMap(part => [...part.matchAll(/<button[^>]*aria-label="([^"]*)"[^>]*>([^<]*)<\/button>/g)].flatMap(([, label, text]) => [label, text])));
  } finally {
    process.kill(-served.pid);
  }
};

test('unit:e2e-settlement-draft-pinned — every e2e case clicks only estoppel confirm labels the HOA estoppel form renders', async () => {
  const labels = await renderedLabels();
  assert.ok(labels.has('Confirm as sub-association: Maple Street Commons Homeowners Association, Inc.'), 'the sample estoppel that does not name its role is confirmed by choosing one');

  const settlement = JSON.parse(readFileSync(join(root, 'e2e/cases/settlement-draft.json'), 'utf8'));
  assert.ok(settlement.steps.some(step => step.action === 'click' && step.text === 'Confirm as sub-association: Maple Street Commons Homeowners Association, Inc.'), 'settlement-draft confirms Maple Street Commons as the sub-association');

  const clicked = readdirSync(join(root, 'e2e/cases')).filter(name => name.endsWith('.json')).flatMap(name =>
    JSON.parse(readFileSync(join(root, 'e2e/cases', name), 'utf8')).steps
      .filter(step => step.action === 'click' && confirmLabel.test(step.text ?? ''))
      .map(step => ({ case: name, text: step.text })));
  assert.ok(clicked.length, 'some e2e case confirms an estoppel');
  for (const step of clicked) assert.ok(labels.has(step.text), `${step.case} clicks “${step.text}”, which src/features/hoa-estoppel.ts does not render`);
});
