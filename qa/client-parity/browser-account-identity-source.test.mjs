import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript-legacy';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

function runtimeDependencies(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  return tree.statements.flatMap(node => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) return [['import', node.moduleSpecifier.text]];
    if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier) return [['export', node.moduleSpecifier.text]];
    return [];
  });
}

test('account identity emits the stable entry and delegates the existing cookie coordinator and dialog', () => {
  const source = read('../../client-entry/clientAccountIdentity.ts');
  const emitted = read('../../public/clientAccountIdentity.js');
  assert.match(emitted, /^\/\/ Generated from client-entry\/clientAccountIdentity\.ts\./);
  assert.doesNotMatch(source, /@ts-(?:nocheck|ignore)\b/);
  const dependencies = runtimeDependencies('clientAccountIdentity.ts', source);
  assert.equal(dependencies.length, 16, 'the checked entry owns the complete browser identity controller');
  assert.deepEqual(runtimeDependencies('clientAccountIdentity.js', emitted), dependencies.map(([kind, specifier]) => [kind,
    specifier.replace(/^\.\.\/(?:public|client-ts)\//, './').replace(/^\.\.\/client-v2\/src\//, './typed-client/'),
  ]));
  assert.match(emitted, /export \{ ACCOUNT_SESSION_READY_KEY \} from "\.\/typed-client\/desktop\/accountSession\.js";/);
  assert.match(emitted, /createAccountSessionCoordinator\(\{/);
  assert.match(emitted, /createAccountDialog\(\{/);
  assert.doesNotMatch(emitted, /\bfetch\s*\(|\bwindow\.io\s*\(/);
});

test('the emitted generation guard preserves current arguments and results and ignores stale callbacks', async () => {
  globalThis.window = { matchMedia: () => ({ matches: false }) };
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  const { getAccountAuthGeneration, guardAccountAuthCallback, beginAccountAuthTransition } = await import('../../public/clientAccountIdentity.js');
  const receipt = { success: true }, details = { account: 'synthetic-only' };
  const calls = [];
  const before = getAccountAuthGeneration();
  const guarded = guardAccountAuthCallback((...values) => { calls.push(values); return receipt; });
  assert.equal(guarded(receipt, details), receipt);
  assert.equal(calls[0][0], receipt);
  assert.equal(calls[0][1], details);
  assert.equal(beginAccountAuthTransition(), before + 1);
  assert.equal(guarded(receipt, details), undefined);
  assert.equal(calls.length, 1);
});
