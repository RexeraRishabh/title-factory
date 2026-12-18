import { execFileSync } from 'node:child_process';
import type { Feature } from '../feature.ts';

/** The commit this app was started from, read once: COMMIT_SHA, else git's checked-out commit, else "unknown". */
const commit = process.env.COMMIT_SHA || (() => {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: import.meta.dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown';
  }
})();

export const version: Feature = {
  name: 'Version',
  routes: [{ method: 'GET', pattern: /^\/version$/, example: '/version', handle: (request, response) => response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ commit })) }],
};
