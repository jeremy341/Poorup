import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const out = await mkdtemp(join(tmpdir(), 'poorup-server-ts-'));
try {
  const result = spawnSync(process.execPath, [
    resolve('node_modules/typescript/bin/tsc'), '-p', 'tsconfig.server.json', '--outDir', out,
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const isCompiledServerFile = name => /\.(?:js|cjs)$/.test(name);
  const files = (await readdir(out)).filter(isCompiledServerFile).sort();
  const tracked = (await readdir('server/typed')).filter(isCompiledServerFile).sort();
  assert.deepEqual(files, tracked, 'generated server file list differs; run npm run build:server');
  for (const file of files) {
    assert.equal(await readFile(join(out, file), 'utf8'), await readFile(join('server/typed', file), 'utf8'),
      file + ' is stale; run npm run build:server');
  }
  console.log('TypeScript server artifacts match their sources.');
} finally {
  await rm(out, { recursive: true, force: true });
}
