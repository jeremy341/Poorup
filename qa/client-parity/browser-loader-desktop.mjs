import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { expect } from '@playwright/test';
import { serverFixture } from './fixture.mjs';

const fixture = await serverFixture();
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
  for (const [width, height] of [[1920, 1080], [2560, 1440]]) {
    for (const unavailable of [false, true]) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        let failures = 0;
        const warnings = [], errors = [], sockets = [];
        page.on('console', message => { if (message.type() === 'warning') warnings.push(message.text()); });
        page.on('pageerror', error => errors.push(error.message));
        page.on('websocket', socket => {
          if (new URL(socket.url()).pathname === '/socket.io/') sockets.push(socket.url());
        });
        if (unavailable) {
          await page.route('**/client-v2-dist/entry.js', async route => { failures++; await route.abort(); });
        }
        await page.goto(fixture.url + '/?client=react', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('html')).toHaveAttribute('data-poorup-client', unavailable ? 'legacy' : 'react');
        await expect(page.locator('body')).not.toHaveAttribute('inert', '');
        await expect(page.locator('#home-alias')).toBeVisible();
        const state = await page.evaluate(async () => {
          const { socket } = await import('/clientSocketAdapter.js');
          return { listeners: socket.listeners('update-state').length, inert: document.body.inert };
        });
        assert.equal(state.inert, false);
        assert.equal(state.listeners, unavailable ? 2 : 1);
        assert.equal(failures, unavailable ? 1 : 0);
        const fallbackWarnings = warnings.filter(message => message.includes('React client could not start'));
        assert.equal(fallbackWarnings.length, unavailable ? 1 : 0);
        assert.ok(sockets.length <= 1, 'No duplicate socket was started by renderer fallback');
        assert.deepEqual(errors, []);
        console.log(JSON.stringify({ width, height, failedBundle: unavailable, listeners: state.listeners, passed: true }));
      } finally { await context.close(); }
    }
  }
} finally {
  await browser?.close();
  await fixture.close();
}
