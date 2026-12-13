// Both the Nest source install and CI build the same browser assets from the lockfile.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dependencies = join(root, 'node_modules');
const publicDir = process.argv[2] || join(root, 'public');
const client = join(publicDir, 'client-v2-dist');
const three = join(publicDir, 'vendor', 'three-dice-r180');

async function licenseFor(name) {
  const pkg = join(dependencies, name);
  const { version, license } = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'));
  const text = await readFile(join(pkg, 'LICENSE'), 'utf8');
  return '## ' + name + ' - ' + version + ' (' + license + ')\n\n' + text.trim();
}

async function desktop() {
  const result = await build({
    absWorkingDir: root,
    entryPoints: ['client-v2/src/entry.tsx'],
    outfile: join(client, 'entry.js'),
    bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022',
    jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
    metafile: true, legalComments: 'inline',
  });
  const packages = new Set();
  for (const input of Object.keys(result.metafile.inputs)) {
    const name = input.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1];
    if (name) packages.add(name);
  }
  const notices = await Promise.all([...packages].sort().map(licenseFor));
  await writeFile(join(client, 'THIRD_PARTY_LICENSES.md'), ['# Licenses', ...notices].join('\n\n') + '\n');
}

async function dice() {
  const pkg = join(dependencies, 'three');
  const { version } = JSON.parse(await readFile(join(pkg, 'package.json'), 'utf8'));
  if (version !== '0.180.0') throw new Error('Review dice compatibility before changing Three.js r180.');
  await mkdir(three, { recursive: true });
  for (const file of ['three.core.min.js', 'three.module.min.js']) {
    await copyFile(join(pkg, 'build', file), join(three, file));
  }
  await copyFile(join(pkg, 'LICENSE'), join(three, 'LICENSE-THREE.txt'));
}

await Promise.all([desktop(), dice()]);
