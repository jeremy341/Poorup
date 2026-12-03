// Deterministic production browser ESM from the strict gameplay sources.
// Checked output keeps the existing static/production-only Node install usable
// until the entire frontend moves to a build-produced asset in all environments.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dest = path.resolve(root, 'public/typed-client/gameplay');
const compile = path.resolve(root, 'node_modules/typescript/lib/tsc.js');
const config = path.resolve(root, 'client-v2/tsconfig.gameplay.json');
const args = process.argv.slice(2);
if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check')) {
  throw new Error('Usage: node scripts/build-client-gameplay.mjs [--check]');
}
const temp = fs.mkdtempSync(path.join(tmpdir(), 'poorup-typed-gameplay-'));
try {
  const result = spawnSync(process.execPath, [compile, '-p', config, '--outDir', temp, '--pretty', 'false'], {
    cwd: root, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Gameplay TypeScript failed (${result.status ?? result.signal}).`);

  const files = directory => fs.existsSync(directory) ? fs.readdirSync(directory).filter(name => name.endsWith('.js')).sort() : [];
  const outputs = files(temp);
  const existing = files(dest);
  if (!outputs.length) throw new Error('Gameplay compilation emitted no modules.');
  if (args[0] === '--check' && existing.join('\n') !== outputs.join('\n')) {
    throw new Error('Generated gameplay module list changed. Run node scripts/build-client-gameplay.mjs.');
  }
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  for (const name of outputs) {
    const source = `// Generated from client-v2/src/gameplay; do not edit.\n${fs.readFileSync(path.join(temp, name), 'utf8')}`;
    const target = path.join(dest, name);
    if (args[0] === '--check') {
      if (fs.readFileSync(target, 'utf8') !== source) {
        throw new Error(`${name} differs from its source. Run node scripts/build-client-gameplay.mjs.`);
      }
    } else {
      fs.writeFileSync(target, source);
    }
  }
  if (args[0] !== '--check') {
    for (const name of existing) {
      if (!outputs.includes(name)) fs.unlinkSync(path.join(dest, name));
    }
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
