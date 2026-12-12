import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript-legacy';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const packageScripts = JSON.parse(read('../../package.json')).scripts;

function directDependencies(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  return tree.statements.flatMap(node => ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly
    ? [node.moduleSpecifier.text]
    : []);
}

test('the checked entry is the served compatibility URL in unchanged dependency order', () => {
  const source = read('../../client-entry/main.ts');
  const generated = read('../../public/main.js');
  assert.match(generated, /^\/\/ Generated from client-entry\/main\.ts\./);
  assert.match(source, /startTableApplication\(\{/);
  assert.doesNotMatch(source, /@ts-(?:nocheck|ignore)\b/);
  const input = directDependencies('main.ts', source);
  const output = directDependencies('main.js', generated);
  assert(input.length > 70, 'the real entry, not a trampoline, is compiled');
  assert.deepEqual(output, input.map(name => name
    .replace(/^\.\.\/(?:public|client-ts)\//, './')
    .replace(/^\.\.\/client-v2\/src\//, './typed-client/')));
  assert.equal(output.filter(path => path === './clientSocketAdapter.js').length, 1);
  assert(output.includes('./typed-client/gameplay/applicationEntry.js'));
});

test('compiler commands select the pinned CLI even when the transform API also provides tsc', () => {
  for (const command of ['typecheck:client', 'build:client', 'typecheck:server', 'build:server']) {
    const invocations = packageScripts[command].split(' && ').filter(step => step.includes('tsc -p'));
    assert.ok(invocations.length, command);
    for (const step of invocations) assert.ok(step.startsWith('node node_modules/typescript/bin/tsc -p '), step);
  }
  assert.equal(typeof ts.transpileModule, 'function', 'the transform API remains available');
});

test('both normal and check-only builds include a semantic browser-entry check', () => {
  assert.match(packageScripts['typecheck:client'], /tsc -p client-entry\/tsconfig\.json/);
  assert.match(packageScripts['build:typed-clients'], /build-client-entry\.mjs$/);
  assert.match(packageScripts['check:typed-clients'], /build-client-entry\.mjs --check$/);
  const options = JSON.parse(read('../../client-entry/tsconfig.json'));
  assert.equal(options.extends, '../client-v2/tsconfig.json');
  assert.equal(JSON.parse(read('../../client-v2/tsconfig.json')).compilerOptions.strict, true);
});
