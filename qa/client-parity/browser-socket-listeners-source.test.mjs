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

test('the checked socket listener adapter preserves the compatibility URLs and gameplay re-export', () => {
  const source = read('../../client-entry/clientSocketListeners.ts');
  const emitted = read('../../public/clientSocketListeners.js');
  assert.match(emitted, /^\/\/ Generated from client-entry\/clientSocketListeners\.ts\./);
  assert.doesNotMatch(source, /@ts-(?:nocheck|ignore)\b/);
  const dependencies = runtimeDependencies('clientSocketListeners.ts', source);
  assert.equal(dependencies.length, 19, 'the checked entry owns the actual account and gameplay adapter');
  assert.deepEqual(runtimeDependencies('clientSocketListeners.js', emitted), dependencies.map(([kind, specifier]) => [kind,
    specifier.replace(/^\.\.\/(?:public|client-ts)\//, './').replace(/^\.\.\/client-v2\/src\//, './typed-client/'),
  ]));
  assert.match(emitted, /export \{ normalizeTradeOffer \} from "\.\/typed-client\/gameplay\/socketComposition\.js";/);
  assert.doesNotMatch(emitted, /\bnew WebSocket\b|\bwindow\.io\s*\(/);
});
