import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { transform } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const source = await readFile(new URL('../../client-v2/src/AccountEntry.tsx', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'tsx', jsx: 'automatic', format: 'esm' });
const portable = code.replace('"react/jsx-runtime"', JSON.stringify(import.meta.resolve('react/jsx-runtime')));
const { AccountEntry } = await import('data:text/javascript;base64,' + Buffer.from(portable).toString('base64'));

function card(mode) {
  return renderToStaticMarkup(createElement(AccountEntry, { mode, title: 'Local fixture', description: 'Form test', submitLabel: 'Proceed' }));
}

function input(markup, field) {
  return markup.match(new RegExp('<input[^>]+ id="account-' + field + '-input"[^>]*>'))?.[0];
}

test('login and registration keep native constraints, password-manager hints, and exactly one form', () => {
  for (const mode of ['login', 'register']) {
    const html = card(mode);
    assert.equal(html.match(/<form /g)?.length, 1);
    assert.match(html, /<form class="account-form" id="account-form">/);
    const username = input(html, 'username'), pass = input(html, 'password');
    for (const attr of ['name="username"', 'autoComplete="username"', 'maxLength="16"', 'minLength="3"', 'pattern="[A-Za-z0-9_]{3,16}"', 'required=""']) assert.ok(username.includes(attr));
    for (const attr of ['name="password"', 'type="password"', 'maxLength="72"', 'minLength="8"', 'required=""']) assert.ok(pass.includes(attr));
    assert.ok(pass.includes(mode === 'login' ? 'autoComplete="current-password"' : 'autoComplete="new-password"'));
    assert.doesNotMatch(pass, /\svalue=/);
    if (mode === 'login') {
      assert.equal(input(html, 'display'), undefined);
      assert.doesNotMatch(username, /aria-describedby=/);
    } else {
      assert.match(input(html, 'display'), /name="displayName"/);
      assert.match(username, /aria-describedby="account-username-status"/);
      assert.match(html, /id="account-username-status" role="status" aria-live="polite"/);
    }
  }
});
