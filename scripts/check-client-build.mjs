import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const relative = 'public/client-v2-dist';
const shipped = ['THIRD_PARTY_LICENSES.md', 'entry.js'];
const temporary = await mkdtemp(join(tmpdir(), 'poorup-release-client-'));

try {
  assert.deepEqual((await readdir(join(root, relative))).sort(), shipped);
  for (const name of shipped) {
    // The local deploy timer installs only production packages from GitHub's
    // source archive. A correct but untracked bundle is absent there.
    const tracked = spawnSync('git', ['ls-files', '--error-unmatch', join(relative, name)], { cwd: root, stdio: 'ignore' });
    assert.equal(tracked.status, 0, `${relative}/${name} must be tracked so the Nest source archive can serve it.`);
  }
  await build({
    configFile: join(root, 'client-v2/vite.config.mjs'),
    build: { outDir: temporary, emptyOutDir: true },
  });
  assert.deepEqual((await readdir(temporary)).sort(), shipped);
  for (const name of shipped) {
    const expected = await readFile(join(root, relative, name));
    const actual = await readFile(join(temporary, name));
    assert(actual.equals(expected), `${relative}/${name} is stale; run npm run build:client and commit both outputs.`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}

console.log('Source-archive browser artifacts match the current build.');
