import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { statuses } from '../src/files.ts';
import { date } from '../src/pages/layout.ts';
import { loadFiles } from '../src/store.ts';

const day = 24 * 60 * 60 * 1000;
const past = ['closed', 'recorded'];
const daysFrom = (today: Date, closingDate: string) => (Date.parse(closingDate) - Date.parse(today.toISOString().slice(0, 10))) / day;

test('unit:sample-files — ten made-up files with unique ids, every status and every field filled', () => {
  const files = loadFiles(new Date());
  assert.equal(files.length, 10);
  assert.equal(new Set(files.map(file => file.id)).size, 10, 'ids are unique');
  for (const status of statuses) assert.ok(files.some(file => file.status === status.id), `a file is at ${status.label}`);
  for (const file of files) {
    assert.deepEqual(Object.keys(file).filter(key => key !== 'contingencies').sort(), ['buyer', 'closer', 'closingDate', 'id', 'lender', 'price', 'property', 'seller', 'status']);
    for (const field of ['id', 'property', 'buyer', 'seller', 'lender'] as const) assert.ok(file[field] && file[field] === file[field].trim(), `file ${file.id} has a ${field}`);
    assert.ok(Number.isInteger(file.price) && file.price >= 100_000 && file.price <= 2_000_000, `file ${file.id} has a house price`);
    assert.match(file.closingDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(statuses.some(status => status.id === file.status), `file ${file.id} has a known status`);
    assert.match(file.property, /^\d+ [A-Za-z .]+(, Unit \w+)?, [A-Za-z .]+, [A-Z]{2} \d{5}$/, `file ${file.id} has a street address`);
  }
});

test('unit:sample-files — the files differ from each other and carry no real customer data', () => {
  const files = loadFiles(new Date());
  for (const field of ['property', 'buyer', 'seller', 'price'] as const) assert.equal(new Set(files.map(file => file[field])).size, 10, `every ${field} is different`);
  assert.ok(new Set(files.map(file => file.lender)).size >= 7, 'lenders vary');
  assert.ok(new Set(files.map(file => file.property.slice(-8, -6))).size >= 6, 'states vary');
  for (const file of files) {
    // Parties and lenders are words only: no account, loan, phone or tax number, no email.
    for (const field of ['buyer', 'seller', 'lender'] as const) assert.match(file[field] ?? '', /^[A-Za-z ,.'-]+$/, `file ${file.id} ${field} is a plain name`);
    // The only numbers on a file are its short id, street number, unit, ZIP code and price.
    assert.match(file.id, /^\d{4}$/);
    assert.doesNotMatch(file.property, /\d{6}|@/, `file ${file.id} address holds no long number`);
  }
});

test('unit:sample-files — closing dates follow the day the app starts', () => {
  for (const start of ['2026-12-18T12:00:00Z', '2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z', '2028-02-29T08:00:00Z', '2031-07-04T17:30:00Z']) {
    const today = new Date(start);
    for (const file of loadFiles(today)) {
      const days = daysFrom(today, file.closingDate);
      assert.ok(Number.isInteger(days), `file ${file.id} closes on a whole day`);
      if (past.includes(file.status)) assert.ok(days < 0, `on ${start} file ${file.id} (${file.status}) closed in the past, not ${days} days from now`);
      else assert.ok(days >= 3 && days <= 40, `on ${start} file ${file.id} (${file.status}) closes in 3 to 40 days, not ${days}`);
    }
  }
  const first = loadFiles(new Date('2026-12-18T12:00:00Z')).map(file => file.closingDate);
  const later = loadFiles(new Date('2027-03-01T12:00:00Z')).map(file => file.closingDate);
  for (const [index, closingDate] of first.entries()) assert.equal((Date.parse(later[index]!) - Date.parse(closingDate)) / day, 73, 'every date moves with today');
});

test('unit:sample-files — npm start lists exactly the ten files with today\'s dates', async () => {
  const port = await new Promise<number>(resolve => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo;
      probe.close(() => resolve(port));
    });
  });
  const served = spawn('npm start', { cwd: new URL('..', import.meta.url), shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`).then(response => response.text());
    let home: string | null = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise<null>(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, 'the server answers');
    // Loaded after the server so both read the same day, even across midnight.
    const files = loadFiles(new Date());
    assert.equal(home.match(/href="\/files\/\d/g)?.length, 10, 'the list has ten rows');
    assert.ok(home.includes('<summary>Show all 10 files</summary>'), 'the list says how many files there are');
    const [shown, hidden] = home.split('<details>');
    assert.equal(shown!.match(/href="\/files\/\d/g)?.length, 5, 'five rows show at first');
    assert.equal(hidden!.split('</details>')[0]!.match(/href="\/files\/\d/g)?.length, 5, 'the other five open under the count');
    assert.ok(!home.includes('Closed · Closed') && !/Closed [A-Z][a-z]{2} \d+, \d{4} · Closed/.test(home), 'a closed file says so once');
    for (const file of files) {
      const closes = `${file.status === 'closed' ? '' : file.status === 'recorded' ? 'Closed ' : 'Closes '}${date(file.closingDate)} · ${statuses.find(status => status.id === file.status)!.label}`;
      assert.ok(home.includes(`<a href="/files/${file.id}">${file.property}</a><span>${closes}</span>`), `the list shows ${file.property}: ${closes}`);
      const page = await get(`/files/${file.id}`);
      for (const shown of [file.buyer, file.seller, file.lender!, `$${file.price.toLocaleString('en-US')}`, date(file.closingDate)]) assert.ok(page.includes(shown.replaceAll("'", '&#39;')), `file ${file.id} shows ${shown}`);
    }

    // A file opened after the start goes first, so it shows without opening the rest of the list.
    const opened = await fetch(`http://127.0.0.1:${port}/files`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ property: '8 Fernbrook Way, Dayton, OH 45419', buyer: 'Ida Renn', seller: 'Paul Oster', price: '250000', closingDate: files[0]!.closingDate, contractAddedAt: new Date().toISOString() }) });
    assert.equal(opened.headers.get('location'), '/files/1011');
    const grown = await get('/');
    assert.ok(grown.includes('<summary>Show all 11 files</summary>'), 'the count follows the list');
    assert.ok(grown.split('<details>')[0]!.includes('<a href="/files/1011">8 Fernbrook Way, Dayton, OH 45419</a>'), 'the new file shows in the first five');
    assert.equal(grown.split('<details>')[0]!.match(/href="\/files\/\d/g)?.length, 5, 'still five rows at first');
    assert.equal(grown.match(/href="\/files\/\d/g)?.length, 11, 'and every file is in the list');
  } finally {
    process.kill(-served.pid!);
  }
});
