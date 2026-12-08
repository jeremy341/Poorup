import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const configDir = join(root, 'client-entry');
const configFile = join(configDir, 'tsconfig.shared.json');
const { files } = JSON.parse(readFileSync(configFile, 'utf8'));
const sources = files.map(file => relative(root, resolve(configDir, file)).split(sep).join('/'));
const args = process.argv.slice(2);
const check = args[0] === '--check';
if (args.length !== Number(check)) throw new Error('Usage: build-shared-browser.mjs [--check]');

const outDir = mkdtempSync(join(tmpdir(), 'poorup-shared-browser-'));
try {
  execFileSync(process.execPath, [
    join(root, 'node_modules/typescript/bin/tsc'),
    '-p', configFile, '--outDir', outDir, '--pretty', 'false',
  ], { cwd: root, stdio: 'inherit' });

  for (const source of sources) {
    const name = basename(source, '.ts');
    const target = join(root, 'public', name + '.js');
    const header = '// Generated from ' + source + '. Run npm run build:shared-browser.\n';
    const output = source.replace(/\.ts$/, '.js');
    const generated = header + readFileSync(join(outDir, output), 'utf8');
    if (!check) writeFileSync(target, generated);
    else if (readFileSync(target, 'utf8') !== generated) {
      throw new Error('Stale shared module: ' + name + '. Run npm run build:shared-browser.');
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
