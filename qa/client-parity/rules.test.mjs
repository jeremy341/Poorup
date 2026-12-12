import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { transform } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RULES_SECTIONS } from '../../public/rulesSections.js';
import { renderRulesPage } from '../../server/rulesPage.js';
import { renderAboutPage } from '../../server/aboutPage.js';

const file = new URL('../../client-v2/src/RulesPage.tsx', import.meta.url);
const {code} = await transform(await readFile(file, 'utf8'), {loader:'tsx',jsx:'automatic',format:'esm'});
const target = code.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const {RulesPage} = await import('data:text/javascript;base64,' + Buffer.from(target).toString('base64'));

const mount = {querySelectorAll:() => []};
globalThis.window = {matchMedia: () => ({matches:false})};
globalThis.document = {querySelector:s => s === '#rules-page-content' ? mount : null};
globalThis.localStorage = {getItem:() => null, setItem:() => {}};
const {state} = await import('../../public/clientState.js');
const {renderRulesSurface} = await import('../../public/clientRulesView.js');
const {installClientRenderers} = await import('../../public/clientRenderer.js');
let view;
installClientRenderers({rulesBook:(element, model) => {assert.equal(element,mount); view=model;}});
const markup = () => renderToStaticMarkup(createElement(RulesPage,view));

test('all chapter selections keep their own text plus all 20 other anchors and correct turn boundaries', () => {
  for (const [index, chapter] of RULES_SECTIONS.entries()) {
    state.rulesSection = chapter.id;
    state.rulesIndexExpanded = index % 2 === 0;
    renderRulesSurface();
    assert.equal(view.chapter.id, chapter.id);
    assert.deepEqual(view.core.concat(view.more).map(x=>x.id).sort(), RULES_SECTIONS.map(x=>x.id).sort());
    assert.equal(view.indexExpanded,state.rulesIndexExpanded);
    assert.equal(view.previous.id, RULES_SECTIONS[index-1]?.id ?? '');
    assert.equal(view.next.id, RULES_SECTIONS[index+1]?.id ?? '');
    assert.equal(view.previous.disabled, index===0);
    assert.equal(view.next.disabled, index===RULES_SECTIONS.length-1);
    const html = markup();
    for (const entry of RULES_SECTIONS) {
      assert.ok(html.includes('id="rules-' + entry.id + '"'));
      assert.ok(html.includes(entry.content), 'the canonical editorial HTML must remain unchanged');
    }
    assert.ok(html.includes('data-rules-section="'+chapter.id+'" aria-current="page"'));
    assert.equal(html.includes('class="rules-more" open'),view.more.some(x=>x.id===chapter.id));
  }
});

test('missing anchors recover to the first chapter; only the board chapter receives the current board as text', () => {
  state.rulesSection='nonexistent-chapter';
  renderRulesSurface();
  assert.equal(view.chapter.id, RULES_SECTIONS[0].id);
  assert.equal(view.chapter.boardNote,null);
  state.rulesSection='board-tiles';
  state.ruleset=null;
  for (const variant of ['standard-40','metro-52','<custom-board>']) {
    state.boardVariant=variant;
    renderRulesSurface();
    const spec = variant === 'metro-52' ? '52 SPACES · 13 PER SIDE' : '40 SPACES · 10 PER SIDE';
    assert.ok(view.chapter.boardNote.includes(spec));
    assert.ok(!view.chapter.officialRulesHtml.includes(variant.toUpperCase()));
    const html = markup();
    assert.ok(html.includes(variant === '<custom-board>' ? '&lt;CUSTOM-BOARD&gt;' : variant.toUpperCase()));
  }
});

test('public no-JavaScript Rules and About keep their own server-rendered, crawlable documents', () => {
  const config={origin:'https://game.example',indexPolicy:'index,follow'};
  const rules=renderRulesPage(config);
  for (const chapter of RULES_SECTIONS) {
    assert.ok(rules.includes('href="#rules-'+chapter.id+'"'));
    assert.ok(rules.includes(chapter.content));
  }
  assert.ok(rules.includes('TechArticle'));
  assert.ok(rules.includes('rel="canonical" href="https://game.example/rules"'));
  const about=renderAboutPage(config);
  assert.ok(about.includes('FAQPage'));
  assert.ok(about.includes('rel="canonical" href="https://game.example/about"'));
});
