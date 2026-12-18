const test = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const net = require('node:net');

const root = join(__dirname, '..');

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(error => (error ? reject(error) : resolve(port)));
  });
});

test('unit:e2e-mainworks-feature-map-pinned — mainworks.json serves the real application and every feature answers', async () => {
  const config = JSON.parse(readFileSync(join(root, 'mainworks.json'), 'utf8'));
  const features = config.featureMap;
  assert.ok(Array.isArray(features) && features.length, 'mainworks.json declares a nonempty featureMap');

  const port = await freePort();
  const served = spawn(config.e2e.serve.command, { cwd: root, shell: true, detached: true, stdio: 'ignore', env: { ...process.env, PORT: String(port) } });
  try {
    const origin = `http://127.0.0.1:${port}`;
    const get = path => fetch(origin + path).then(async response => ({ status: response.status, type: response.headers.get('content-type') ?? '', body: await response.text() }));
    let home = null;
    for (let tries = 0; !home && tries < 100; tries++) home = await get('/').catch(() => new Promise(resolve => setTimeout(resolve, 100, null)));
    assert.ok(home, `the declared serve answers on the PORT it is given (${port})`);

    assert.match(home.type, /^text\/html/, 'the home page is the application, not mainworks.json');
    assert.match(home.body, /Title Factory/);
    assert.notEqual(home.body, readFileSync(join(root, 'mainworks.json'), 'utf8'));
    for (const feature of features) {
      assert.deepEqual(feature.traps, [], `${feature.name} declares its traps`);
      assert.equal((await get(feature.url)).status, 200, `${feature.name} answers at ${feature.url}`);
    }
    assert.equal((await get('/no-such-page')).status, 404, 'an unknown path is not answered as a feature');
  } finally {
    process.kill(-served.pid);
  }
});
