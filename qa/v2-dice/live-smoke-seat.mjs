import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import { installDiceInstrumentation } from './live-smoke-instrumentation.mjs';

export async function openDiceSeat({
  browser, viewport, label, reduce = false, noWebGL = false,
  origin, previewURL, useBuiltPreview, parlor, checkpoint,
}) {
  const context = await createSeatContext(browser, viewport, label, reduce, noWebGL);
  const { probe } = await openLegacyProbe(context, origin);
  const page = await chooseActivePage(context, probe, useBuiltPreview);
  const activity = observePageActivity(page);
  page.setDefaultTimeout(25000);
  await verifyBuiltPreview(page, activity.requests, previewURL, useBuiltPreview, parlor);
  await installDiceInstrumentation(page, useBuiltPreview);
  await page.locator('#home-alias').fill(label);
  checkpoint(`${label} ready (${activity.requests.length} requests)`);
  return {
    page, context, requests: activity.requests, errors: activity.errors,
    warnings: activity.warnings, failed: activity.failed, label,
  };
}

async function createSeatContext(browser, viewport, label, reduce, noWebGL) {
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 1, colorScheme: 'dark',
    reducedMotion: reduce ? 'reduce' : 'no-preference',
  });
  if (label === 'Alex' || noWebGL) await context.addInitScript(recordAudioTones);
  if (noWebGL) await context.addInitScript(disableWebGL2);
  return context;
}

function recordAudioTones() {
  const audio = window.AudioContext || window.webkitAudioContext;
  const createOscillator = audio.prototype.createOscillator;
  window.__diceTones = [];
  audio.prototype.createOscillator = function(...args) {
    const oscillator = createOscillator.apply(this, args);
    const start = oscillator.start.bind(oscillator);
    oscillator.start = (...timing) => {
      window.__diceTones.push(oscillator.frequency.value);
      return start(...timing);
    };
    return oscillator;
  };
}

function disableWebGL2() {
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(name, ...options) {
    return name === 'webgl2' ? null : original.call(this, name, ...options);
  };
}

async function openLegacyProbe(context, origin) {
  const probe = await context.newPage();
  const defaultRequests = [];
  probe.on('request', request => defaultRequests.push(new URL(request.url()).pathname));
  await probe.goto(`${origin}/?client=legacy`, { waitUntil: 'commit', timeout: 60000 });
  await expect(probe.locator('html')).toHaveAttribute('data-poorup-client', 'legacy', { timeout: 25000 });
  await expect(probe.locator('#home-alias')).toBeVisible();
  assert.ok(!defaultRequests.some(isDiceRendererRequest), 'The legacy override downloads no dice overlay or Three.js.');
  return { probe, defaultRequests };
}

function isDiceRendererRequest(url) {
  return url.startsWith('/dice/') || url.includes('three-dice');
}

async function chooseActivePage(context, probe, useBuiltPreview) {
  if (!useBuiltPreview) return probe;
  await probe.evaluate(() => sessionStorage.removeItem('poorup.client.preview'));
  await probe.close();
  return context.newPage();
}

function observePageActivity(page) {
  const errors = [], warnings = [], requests = [], failed = [];
  page.on('pageerror', error => errors.push({ url: page.url(), message: error.message, stack: error.stack }));
  page.on('console', message => { if (message.type() === 'error') warnings.push(message.text()); });
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('requestfailed', request => failed.push([request.url(), request.failure()?.errorText]));
  return { errors, warnings, requests, failed };
}

async function verifyBuiltPreview(page, requests, previewURL, useBuiltPreview, parlor) {
  if (!useBuiltPreview) return;
  await page.goto(previewURL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-poorup-client', 'react');
  if (parlor) await expect(page.locator('html')).toHaveAttribute('data-poorup-preview', 'parlor');
  await expect(page.locator('.poorup-dice-stage')).toHaveCount(1);
  await page.waitForFunction(() => !document.body.inert, null, { polling: 45 });
  assert.ok(!requests.some(isPreviewRendererRequest), 'The home screen still does not load Three.js.');
}

function isPreviewRendererRequest(url) {
  return url.includes('three-dice') || url.endsWith('/renderer.js');
}
