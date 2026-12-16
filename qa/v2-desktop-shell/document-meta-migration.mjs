#!/usr/bin/env node
// Compare actual titles and head metadata without emitting duplicate screenshots.
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { expect as playwrightExpect } from '@playwright/test';
import { repo } from '../client-parity/fixture.mjs';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const { values } = parseArgs({ options: {
  before: { type: 'string' }, after: { type: 'string', default: repo },
  out: { type: 'string', default: 'qa-artifacts/desktop-document-meta' },
  width: { type: 'string', multiple: true }, renderer: { type: 'string', multiple: true },
} });
assert(values.before, 'Pass --before with the exact clean baseline checkout.');
const before = resolve(values.before), after = resolve(values.after), output = resolve(values.out);
assert.notEqual(before, after, 'Baseline and candidate need separate checkouts');
const git = (checkout, args) => execFileSync('git', args, { cwd: checkout, encoding: 'utf8' }).trim();
const baseline = git(before, ['rev-parse', 'HEAD']), candidate = git(after, ['rev-parse', 'HEAD']);
for (const checkout of [before, after]) {
  assert.equal(git(checkout, ['status', '--porcelain', '--untracked-files=no']), '', 'Verify from clean committed source trees');
}
const viewports = [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }].filter(v => !values.width || values.width.includes(String(v.width)));
const renderers = ['react', 'legacy'].filter(r => !values.renderer || values.renderer.includes(r));
assert(viewports.length > 0 && renderers.length > 0, 'Choose a requested desktop width and renderer');

const syntheticOrigin = 'https://poorup-metadata.invalid';
const hook = fileURLToPath(new URL('../client-parity/loopback-only.mjs', import.meta.url));

async function indexedFixture(checkout) {
  const temp = await mkdtemp(join(tmpdir(), 'poorup-indexed-metadata-fixture-'));
  const child = fork(join(checkout, 'server/server.js'), [], {
    cwd: checkout, execArgv: ['--import', hook], silent: true,
    // This reserved .invalid origin is emitted only as metadata; the real
    // app is reachable only at a disposable ephemeral loopback address.
    env: { PATH: process.env.PATH, NODE_ENV: 'test', TZ: 'UTC', PORT: '0',
      POORUP_DATA_DIR: temp, POORUP_PUBLIC_ORIGIN: syntheticOrigin, POORUP_INDEX_POLICY: 'index,follow' },
  });
  const stopped = new Promise(resolve => child.once('exit', resolve));
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data).slice(-4096); });
  async function close() {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await stopped;
    await rm(temp, { recursive: true, force: true });
  }
  try {
    const address = await new Promise((resolve, reject) => {
      const cleanup = () => { clearTimeout(timer); child.off('message', got); child.off('error', failed); child.off('exit', exited); };
      const got = message => { if (message?.kind === 'ready') { cleanup(); resolve(message.address); } };
      const failed = error => { cleanup(); reject(error); };
      const exited = (code, signal) => failed(new Error('Fixture closed before listen: ' + (signal || code)));
      const timer = setTimeout(() => failed(new Error('Fixture did not bind loopback')), 20_000);
      child.on('message', got).once('error', failed).once('exit', exited);
    });
    assert.equal(address.address, '127.0.0.1');
    const url = 'http://127.0.0.1:' + address.port;
    assert.equal((await fetch(url + '/healthz', { signal: AbortSignal.timeout(3000) })).status, 200);
    return { url, close };
  } catch (error) {
    await close();
    throw new Error(error.message + '\n' + logs, { cause: error });
  }
}

const homeTitle = 'Poorup – Free Online Monopoly-Style Game, No Signup';
const entities = ['Organization', 'WebSite', ['VideoGame', 'WebApplication']];
const publicRoutes = [
  { path: '/', view: 'home', title: homeTitle, announcement: 'Poorup | Home', types: entities },
  { path: '/about', view: 'about', title: 'About Poorup – Free Online Property Trading Board Game',
    announcement: 'Poorup | About', types: [...entities, 'BreadcrumbList', 'FAQPage'] },
  { path: '/rules', view: 'rules', hash: '#rules-cards', title: 'Poorup Rules – How to Play the Online Property Board Game',
    announcement: 'Poorup | Rules', types: [...entities, 'BreadcrumbList', 'TechArticle'] },
];

function readHead(page) {
  return page.evaluate(() => {
    const values = (selector, attribute) => [...document.head.querySelectorAll(selector)].map(node => node.getAttribute(attribute));
    const meta = name => values('meta[name="' + name + '"]', 'content');
    const og = property => values('meta[property="og:' + property + '"]', 'content');
    return {
      title: document.title, robots: meta('robots'), descriptions: meta('description'),
      canonical: values('link[rel=canonical]', 'href'), alternate: values('link[rel=alternate][type="text/markdown"]', 'href'),
      ogUrl: og('url'), ogTitle: og('title'), ogDescription: og('description'), ogType: og('type'),
      ogImage: og('image'), ogWidth: og('image:width'), ogHeight: og('image:height'), ogImageType: og('image:type'),
      twitterCard: meta('twitter:card'), twitterImage: meta('twitter:image'),
      structured: [...document.head.querySelectorAll('script[type="application/ld+json"]')].map(node => JSON.parse(node.textContent)),
    };
  });
}

const time = '2026-12-03T19:00:00Z';
const code = 'METAQX';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined });
const results = [];
const errors = [];

function captureDocumentAnnouncements() {
  // The same live region also announces connections and table events.
  // Record the actual written text even when another event replaces it.
  window.qaDocumentAnnouncements = [];
  new MutationObserver(records => {
    const additions = records
      .filter(record => record.target instanceof Element && record.target.matches('[data-document-announcer]'))
      .flatMap(record => [...record.addedNodes].map(addition => addition.textContent))
      .filter(Boolean);
    window.qaDocumentAnnouncements.push(...additions);
  }).observe(document, { subtree: true, childList: true });
}

async function verifyPublicPages({ raw, pathFor, open, page, announce, evidence }) {
  for (const route of publicRoutes) {
    await raw.goto(pathFor(route), { waitUntil: 'domcontentloaded' });
    await expect(raw).toHaveTitle(route.title);
    const served = await readHead(raw);
    assert.deepEqual(served.canonical, [syntheticOrigin + route.path]);
    assert.deepEqual(served.ogUrl, served.canonical);
    assert.deepEqual(served.ogTitle, [route.title]);
    assert.equal(served.descriptions.length, 1);
    assert(served.descriptions[0].length > 80);
    assert.deepEqual(served.ogDescription, served.descriptions);
    assert.match(served.robots[0], /^index,follow/);
    assert.deepEqual(served.ogImage, [syntheticOrigin + '/assets/social/poorup-og-1200x630.png']);
    assert.deepEqual([served.ogWidth[0], served.ogHeight[0], served.ogImageType[0]], ['1200', '630', 'image/png']);
    assert.deepEqual(served.twitterCard, ['summary_large_image']);
    assert.deepEqual(served.twitterImage, served.ogImage);
    assert.deepEqual(served.structured.flatMap(item => item['@graph']?.map(node => node['@type']) || [item['@type']]), route.types);

    await open(route);
    await expect(page.locator('#view-' + route.view)).toBeVisible();
    await expect(page).toHaveTitle(route.title);
    await announce(route.announcement);
    assert.deepEqual(await readHead(page), served, route.path + ': no SSR metadata rewritten on bootstrap');
    evidence.public.push({ path: route.path, head: served, announcement: route.announcement });
  }
}

async function verifyPrivateRoutes({ raw, pathFor, open, page, announce, evidence }) {
  const closedRoutes = [
    { path: '/profile', view: 'profile', title: 'Poorup | Profile', click: '#home-profile-tab' },
    { path: '/social', params: '&surface=social', view: 'social', title: 'Poorup | Parlor social' },
    { path: '/rankings', params: '&surface=rankings', view: 'rankings', title: 'Poorup | Rankings' },
    { path: '/admin/analytics', view: 'admin-analytics', title: 'Poorup | Analytics' },
  ];
  for (const route of closedRoutes) {
    await raw.goto(pathFor(route), { waitUntil: 'domcontentloaded' });
    const served = await readHead(raw);
    assert.deepEqual(served.robots, ['noindex,nofollow'], route.path);
    assert.deepEqual(served.structured, [], route.path);
    assert.deepEqual(served.alternate, [], route.path);
    await open(route);
    if (route.click) await page.locator(route.click).click();
    await expect(page.locator('#view-' + route.view)).toBeVisible();
    await expect(page).toHaveTitle(route.title);
    await announce(route.title);
    assert.deepEqual(await readHead(page), { ...served, title: route.title });
    evidence.restricted.push({ path: route.path, head: await readHead(page), announcement: route.title });
  }
}

async function run(checkout, label, viewport, renderer) {
  const local = await indexedFixture(checkout);
  const contexts = [];
  const evidence = { label, viewport, renderer, public: [], restricted: [], transitions: [] };
  try {
    async function contextFor(javaScriptEnabled) {
      const context = await browser.newContext({ viewport, javaScriptEnabled, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === local.url ? route.continue() : route.abort());
      if (javaScriptEnabled) await context.addInitScript(captureDocumentAnnouncements);
      return context;
    }
    const raw = await (await contextFor(false)).newPage();
    const page = await (await contextFor(true)).newPage();
    page.setDefaultTimeout(13_000);
    await page.clock.setFixedTime(new Date(time));
    page.on('pageerror', err => errors.push({ label, viewport, renderer, error: err.message }));
    const live = page.locator('[data-document-announcer]');
    const pathFor = route => local.url + route.path + '?client=' + renderer + (route.params || '') + (route.hash || '');
    async function open(route) {
      await page.goto(pathFor(route), { waitUntil: 'domcontentloaded' });
      await expect(page.locator('html')).toHaveAttribute('data-poorup-client', renderer);
    }
    async function announce(copy) {
      await expect(live).toHaveAttribute('role', 'status');
      await expect(live).toHaveAttribute('aria-live', 'polite');
      await expect(live).toHaveAttribute('aria-atomic', 'true');
      await expect.poll(() => page.evaluate(text => window.qaDocumentAnnouncements.includes(text), copy)).toBe(true);
    }
    async function record(step, title, announcement, pathname) {
      await expect(page).toHaveTitle(title);
      await announce(announcement);
      assert.equal(new URL(page.url()).pathname, pathname);
      evidence.transitions.push({ step, title, announcement, pathname, head: await readHead(page) });
    }
    await verifyPublicPages({ raw, pathFor, open, page, announce, evidence });

    // Same-document About history must not replace the first document's
    // canonical/structured data, and going back restores its served title.
    await open({ path: '/' });
    const firstHead = await readHead(page);
    await page.evaluate(() => { window.qaDocumentAnnouncements.length = 0; });
    await page.locator('#view-home a.ticker-link[href="/about"]').click();
    await expect(page.locator('#view-about')).toBeVisible();
    await record('in-app-about', 'Poorup | About', 'Poorup | About', '/about');
    assert.deepEqual(await readHead(page), { ...firstHead, title: 'Poorup | About' });
    await page.evaluate(() => { window.qaDocumentAnnouncements.length = 0; });
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('#view-home')).toBeVisible();
    await record('back-home', homeTitle, 'Poorup | Home', '/');
    assert.deepEqual(await readHead(page), firstHead);

    await verifyPrivateRoutes({ raw, pathFor, open, page, announce, evidence });

    await open({ path: '/play' });
    await expect(page.locator('#home-signal-sync-value')).toHaveText('LIVE SERVER');
    await page.locator('#home-alias').fill('METADATA QA');
    await page.locator('#open-create-btn').click();
    const rooms = page.locator('#rooms-modal');
    await rooms.locator('#room-create-name').fill('LOCAL META TABLE');
    await rooms.locator('#room-create-visibility-selector [data-vis="private"]').click();
    await rooms.locator('#room-create-code').fill(code);
    await rooms.locator('#room-create-btn').click();
    await expect(page.locator('#setup-start-btn')).toBeVisible();
    await page.locator('#setup-start-btn').click();
    await expect(page.locator('#topnav-room')).toHaveText(code);
    await expect(page.locator('#topnav-turn-label')).toHaveText('LOBBY');
    const table = 'Poorup | Table | ' + code;
    await record('private-room-view', table, table, '/play');
    assert.deepEqual((await readHead(page)).robots, ['noindex,nofollow']);
    assert.deepEqual((await readHead(page)).structured, []);
    results.push(evidence);
    console.log('PASS ' + label + ' ' + renderer + ' ' + viewport.width + 'x' + viewport.height + ': unchanged head, public/closed titles, About history and local room announcement');
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await local.close();
  }
}

try {
  for (const viewport of viewports) {
    for (const renderer of renderers) {
      await run(before, 'before', viewport, renderer);
      await run(after, 'after', viewport, renderer);
      const [old, candidate] = results.slice(-2);
      assert.deepEqual({ ...candidate, label: old.label }, old, 'Compared browser metadata differs');
    }
  }
  assert.deepEqual(errors, [], 'Browser emitted application errors');
  assert.equal(git(before, ['rev-parse', 'HEAD']), baseline);
  assert.equal(git(after, ['rev-parse', 'HEAD']), candidate);
  await writeFile(join(output, 'document-metadata-comparison.json'), JSON.stringify({
    before: baseline, after: candidate, fixture: 'fresh loopback application with a reserved .invalid canonical; no external access or real accounts',
    browser: 'Chromium', browserVersion: browser.version(), day: time, results, errors,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
