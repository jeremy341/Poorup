// Both the Nest source install and CI build the same browser assets from the lockfile.
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dependencies = join(root, 'node_modules');
const publicDir = process.argv[2] || join(root, 'public');
const client = join(publicDir, 'client-v2-dist');
const three = join(publicDir, 'vendor', 'three-dice-r187');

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
  if (version !== '0.187.0') throw new Error('Review dice compatibility before changing Three.js r187.');
  await mkdir(three, { recursive: true });
  // r187 no longer ships pre-minified build files. Minify its split ESM files
  // from the exact production dependency, keeping the module's core import local.
  const coreFile = join(three, 'three.core.min.js');
  const moduleFile = join(three, 'three.module.min.js');
  await Promise.all([
    build({ entryPoints: [join(pkg, 'build', 'three.core.js')], outfile: coreFile, minify: true, format: 'esm', platform: 'browser', target: 'es2022' }),
    build({ entryPoints: [join(pkg, 'build', 'three.module.js')], outfile: moduleFile, minify: true, format: 'esm', platform: 'browser', target: 'es2022' }),
  ]);
  const moduleSource = await readFile(moduleFile, 'utf8');
  const coreImport = /(["'])\.\/three\.core\.js\1/g;
  const coreImports = [...moduleSource.matchAll(coreImport)];
  if (coreImports.length !== 2) throw new Error('Expected the Three.js module to import its core twice.');
  await writeFile(moduleFile, moduleSource.replace(coreImport, '"./three.core.min.js"'));
  await copyFile(join(pkg, 'LICENSE'), join(three, 'LICENSE-THREE.txt'));
}

await Promise.all([desktop(), dice()]);
