import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript-legacy';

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

test('the original Parlor plates repaint only on board and React tile insertions', async t => {
  class BoardElement {
    constructor(id = '', tile = false, leaves = []) {
      this.id = id;
      this.tile = tile;
      this.leaves = leaves;
      this.attributes = new Map();
    }
    querySelectorAll() { return this.leaves; }
    matches(selector) { return selector === '.tile' && this.tile; }
    hasAttribute(name) { return this.attributes.has(name); }
    setAttribute(name, value) { this.attributes.set(name, value); }
  }

  const leaf = sprite => ({ dataset: { sprite }, innerHTML: '' });
  const original = leaf('board-power');
  const grid = new BoardElement('fixture-grid', false, [original]);
  const observers = [];
  class FixtureObserver {
    constructor(callback) { this.notify = callback; }
    observe(target) { if (target === grid) observers.push(this); }
  }
  const replacements = { HTMLElement: BoardElement, MutationObserver: FixtureObserver };
  const descriptors = Object.keys(replacements).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.assign(globalThis, replacements);
  t.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });

  const { installParlorBoardArt } = await import('../../public/design-v2/parlor-board-art.js');
  installParlorBoardArt(grid);
  installParlorBoardArt(grid);
  assert.equal(observers.length, 1, 'one installation observes tile insertions');
  assert.deepEqual(original.dataset, { sprite: 'board-power', done: '1', parlorArt: 'board-power' });
  assert.match(original.innerHTML, /<svg[^>]*viewBox="0 0 5 6"/);

  const prison = leaf('board-prison');
  const passingBy = leaf('board-passing');
  const nested = leaf('board-water');
  const ignored = leaf('board-water');
  const reactRoot = new BoardElement('react-board-tiles', false, [prison]);
  observers[0].notify([
    { target: grid, addedNodes: [reactRoot, new BoardElement('', false, [ignored])] },
    { target: reactRoot, addedNodes: [new BoardElement('', true, [passingBy])] },
    { target: new BoardElement('token-layer'), addedNodes: [new BoardElement('', true, [nested])] },
  ]);
  assert.match(prison.innerHTML, /<svg[^>]*viewBox="0 0 16 10"/);
  assert.match(passingBy.innerHTML, /passing-by-bars[.]svg/);
  assert.equal(ignored.innerHTML, '');
  assert.equal(nested.innerHTML, '');
});
