import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

function runtimeDependencies(file, source) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  return tree.statements.flatMap(node => ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly ? [node.moduleSpecifier.text] : []);
}

test('the Parlor compatibility entry emits the checked implementation and its original delegates', () => {
  const source = read('../../client-entry/clientParlorBindings.ts');
  const emitted = read('../../public/clientParlorBindings.js');
  assert.match(emitted, /^\/\/ Generated from client-entry\/clientParlorBindings\.ts\./);
  assert.doesNotMatch(source, /@ts-(?:nocheck|ignore)\b/);
  const dependencies = runtimeDependencies('clientParlorBindings.ts', source);
  assert.equal(dependencies.length, 9);
  assert.deepEqual(runtimeDependencies('clientParlorBindings.js', emitted), dependencies.map(specifier =>
    specifier.replace(/^\.\.\/(?:public|client-ts)\//, './').replace(/^\.\.\/client-v2\/src\//, './typed-client/')));
});

test('the Parlor player history button keeps the disabled, selection, pending, timeout and receipt rules', async t => {
  class ElementFixture {}
  const labels = { textContent: 'MATCH HISTORY' }, calls = [], timers = new Map();
  const button = {
    disabled: false, dataset: { playerAction: 'history' }, attributes: new Map(),
    querySelector: () => labels,
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
  };
  const listeners = new Map(), polite = { textContent: '' };
  const card = { addEventListener(name, callback) { listeners.set(name, callback); } };
  const target = Object.assign(new ElementFixture(), { closest: selector => selector === '[data-player-action]' ? button : null });
  const replacements = {
    window: { matchMedia: () => ({ matches: false }) },
    document: { querySelector: selector => selector === '#player-card' ? card : selector === '#system-announcer' ? polite : null, querySelectorAll: () => [] },
    Element: ElementFixture, setTimeout: run => { const key = Symbol(); timers.set(key, run); return key; },
    clearTimeout: key => timers.delete(key),
  };
  const originals = Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  Object.assign(globalThis, replacements);
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const { state } = await import('../../public/clientState.js');
  const { bindParlorSurfaces } = await import('../../public/clientParlorBindings.js');
  bindParlorSurfaces({ emitServer: (...args) => calls.push(args) });
  const click = () => listeners.get('click')({ target });
  click();
  state.selectedPlayer = { accountId: 'local-sample' };
  button.disabled = true;
  click();
  assert.equal(calls.length, 0);
  button.disabled = false;
  click();
  click();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 2), ['get-match-history', { accountId: 'local-sample' }]);
  assert.equal(labels.textContent, 'PROCESSING…');
  assert.equal(button.attributes.get('aria-busy'), 'true');
  assert.equal(button.disabled, true);
  assert.equal(timers.size, 1);
  const pending = button._pendingTimer;
  timers.get(pending)();
  assert.equal(button.disabled, false);
  assert.equal(labels.textContent, 'MATCH HISTORY');
  assert.equal(button.attributes.has('aria-busy'), false);
  assert.equal(timers.has(pending), false);
  assert.match(polite.textContent, /That social action timed out/);
  click();
  const retryTimer = button._pendingTimer;
  const history = [{ mode: 'ordinary-sample' }];
  calls[1][2]({ success: true, history });
  assert.equal(state.selectedPlayerHistory, history);
  assert.equal(state.selectedPlayerView, 'history');
  assert.equal(button.disabled, false);
  assert.equal(timers.has(retryTimer), false);
});
