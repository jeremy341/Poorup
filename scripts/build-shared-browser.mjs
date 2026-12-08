import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const names = ['gameActionIds', 'gamePresentationTiming'];
const args = process.argv.slice(2);
const check = args[0] === '--check';
if (args.length !== Number(check)) throw new Error('Usage: build-shared-browser.mjs [--check]');

const outDir = mkdtempSync(join(tmpdir(), 'poorup-shared-browser-'));
try {
  execFileSync(process.execPath, [
    join(root, 'node_modules/typescript/bin/tsc'),
    '-p', join(root, 'client-entry/tsconfig.shared.json'), '--outDir', outDir, '--pretty', 'false',
  ], { cwd: root, stdio: 'inherit' });

  for (const name of names) {
    const target = join(root, 'public', name + '.js');
    const header = '// Generated from client-entry/' + name + '.ts. Run npm run build:shared-browser.\n';
    const generated = header + readFileSync(join(outDir, name + '.js'), 'utf8');
    if (!check) writeFileSync(target, generated);
    else if (readFileSync(target, 'utf8') !== generated) {
      throw new Error('Stale shared module: ' + name + '. Run npm run build:shared-browser.');
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
