import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'poorup-release-client-'));
const assets = {
  'client-v2-dist': ['THIRD_PARTY_LICENSES.md', 'entry.js'],
  'vendor/three-dice-r187': ['LICENSE-THREE.txt', 'three.core.min.js', 'three.module.min.js'],
};
const read = file => readFile(join(root, file), 'utf8');

async function verifyDirectory(directory, files) {
  for (const folder of [temporary, join(root, 'public')]) {
    assert.deepEqual((await readdir(join(folder, directory))).sort(), files);
  }
  for (const file of files) {
    const expected = await readFile(join(temporary, directory, file));
    const actual = await readFile(join(root, 'public', directory, file));
    assert(expected.length && actual.equals(expected), file + ' is stale. Run npm run build:browser-assets.');
  }
}

try {
  const pkg = JSON.parse(await read('package.json'));
  const lock = JSON.parse(await read('package-lock.json'));
  assert.equal(pkg.scripts.postinstall, 'node scripts/build-browser-assets.mjs');
  for (const name of ['react', 'react-dom', 'three', 'esbuild']) {
    const dep = lock.packages['node_modules/' + name];
    assert.equal(dep.version, pkg.dependencies[name]);
    assert(!dep.dev && dep.integrity, name + ' must be pinned for a production install');
  }
  execFileSync(process.execPath, ['scripts/build-browser-assets.mjs', temporary], { cwd: root, stdio: 'inherit' });
  for (const [directory, files] of Object.entries(assets)) await verifyDirectory(directory, files);
  const licenses = await read('public/client-v2-dist/THIRD_PARTY_LICENSES.md');
  for (const name of ['react', 'react-dom', 'scheduler']) assert(licenses.includes('## ' + name + ' - '));
} finally {
  await rm(temporary, { recursive: true, force: true });
}
console.log('Production browser assets match the pinned build.');
