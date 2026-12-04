import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = join(root, 'public/typed-client/desktop');
const temporary = mkdtempSync(join(tmpdir(), 'poorup-desktop-ts-'));
const check = process.argv.includes('--check');
const stale = 'Desktop runtime artifacts are stale. Run node scripts/build-client-desktop.mjs and commit the regenerated files with their sources.';
try {
  execFileSync(process.execPath, [
    join(root, 'node_modules/typescript/bin/tsc'), '-p', join(root, 'client-v2/tsconfig.desktop.json'),
    '--outDir', temporary,
  ], { cwd: root, stdio: 'inherit' });
  const emitted = readdirSync(temporary).sort();
  assert(emitted.length > 0 && emitted.every(name => name.endsWith('.js')));
  if (check) {
    assert.deepEqual(readdirSync(destination).filter(name => name.endsWith('.js')).sort(), emitted, stale);
    for (const name of emitted) {
      assert(readFileSync(join(temporary, name)).equals(readFileSync(join(destination, name))), name + ': ' + stale);
    }
  } else {
    mkdirSync(destination, { recursive: true });
    for (const name of readdirSync(destination)) {
      if (name.endsWith('.js') && !emitted.includes(name)) rmSync(join(destination, name));
    }
    for (const name of emitted) copyFileSync(join(temporary, name), join(destination, name));
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
