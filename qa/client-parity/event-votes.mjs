// Desktop-only presentation and three-seat socket journeys. Start disposable,
// synthetic-data loopback servers first. Neither external URLs nor live rooms
// are accepted. A second URL can point to an unmodified legacy checkout.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const url = new URL(process.argv[2]);
const legacyUrl = new URL(process.argv[3] || url);
for (const base of [url, legacyUrl]) assert.equal(base.hostname, '127.0.0.1', 'Run on a disposable loopback server.');
const artifacts = process.env.POORUP_QA_ARTIFACTS;
if (artifacts) await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.POORUP_QA_BROWSER || undefined, args: ['--disable-dev-shm-usage'] });
const errors = [];
const passingBallot = process.env.POORUP_QA_BALLOT_PASS === '1';
const rows = [];

async function seat(viewport, mode, base = url) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce', colorScheme: 'dark', deviceScaleFactor: 1 });
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(7500);
  await page.route('**/*', route => {
    const target = new URL(route.request().url());
    return target.protocol !== 'http:' && target.protocol !== 'https:' || target.origin === base.origin ? route.continue() : route.abort();
  });
  await page.goto(new URL('/?client=' + mode, base).href);
  await page.waitForFunction(mode => !document.body.inert && (mode !== 'react' || document.documentElement.dataset.poorupClient === 'react'), mode);
  // Wait for this fresh seat's automatic restore to settle before presenting
  // a fixture or entering a room. Both events use the same ordered connection.
  await page.waitForFunction(async () => (await import('/clientSocketAdapter.js')).socket?.connected);
  await page.evaluate(async () => {
    const { emitServer } = await import('/clientSocketAdapter.js');
    await new Promise(resolve => emitServer('list-rooms', {}, resolve));
    await document.fonts.ready;
  });
  return page;
}

async function eventFixture(page, mode, width) {
  await page.evaluate(async () => {
    const { state } = await import('/clientState.js');
    const { renderGlobalEvent } = await import('/clientGlobalEventRender.js');
    document.querySelector('#view-home').classList.add('is-hidden');
    document.querySelector('#view-game').classList.remove('is-hidden');
    document.querySelector('#setup-wrap').classList.add('is-hidden');
    Object.assign(state, { phase: 'playing', gameStarted: true, roomCode: 'QA-EVENT',
      players: [{ id: 'my-seat', serverId: 'my-seat' }], globalEventVotePending: false,
      globalEvent: { id: 'city-election', title: 'CITY ELECTION', category: 'CIVIC', phase: 'voting',
        summary: 'The table decides its next policy.', voteRound: 4, votes: {},
        effects: { taxMultiplier: 0.8, rentMultiplier: 1.2, constructionBlocked: true, casinoEntryFee: 20 },
        choices: [{ id: 'lower-tax', label: 'LOWER TAX', description: 'Lower taxes' }, { id: 'hold', label: 'HOLD' }] }
    });
    renderGlobalEvent();
  });
  assert.equal(await page.locator('#global-event-announcer').textContent(), 'Global event: CITY ELECTION. A vote is open.');
  assert.equal(await page.locator('#global-event-ribbon-cue').textContent(), 'VOTE NOW');
  await page.locator('#global-event-banner:not(.is-hidden):not(.is-delayed)').waitFor().catch(async err => {
    console.error(mode, await page.evaluate(async () => { const {state} = await import('/clientState.js'); const banner=document.querySelector('#global-event-banner'); return { phase:state.phase, event:state.globalEvent?.id, classes:banner.className, render:banner.dataset.clientRenderer, view:document.querySelector('#view-game').className, rect:banner.getBoundingClientRect().toJSON() }; }), errors);
    throw err;
  });
  assert.equal(await page.locator('#global-event-effects > span').count(), 4);
  assert.equal(await page.locator('#global-event-compact-effects > span').count(), 3);
  assert.equal(await page.locator('#global-event-toggle').getAttribute('aria-expanded'), 'true');
  if (mode === 'react') assert.equal(await page.locator('#global-event-banner').getAttribute('data-client-renderer'), 'react');
  const clips = {};
  async function shot(key) {
    await page.mouse.move(0, 0);
    clips[key] = await page.locator('#global-event-banner').screenshot({ animations: 'disabled' });
    if (artifacts) await writeFile(resolve(artifacts, width + '-' + mode + '-' + key + '.png'), clips[key]);
  }
  await shot('expanded');
  await page.locator('#global-event-toggle').click();
  assert.equal(await page.locator('#global-event-compact-vote').getAttribute('aria-expanded'), 'false');
  await shot('compact');
  await page.locator('#global-event-compact-vote').click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'global-event-toggle');
  const choice = page.locator('[data-global-choice="hold"]');
  await choice.focus();
  await page.evaluate(async () => (await import('/clientGlobalEventRender.js')).renderGlobalEvent());
  assert.equal(await page.evaluate(() => document.activeElement.dataset.globalChoice), 'hold');
  await page.evaluate(async () => {
    (await import('/clientState.js')).state.globalEvent.votes['my-seat'] = 'hold';
    (await import('/clientGlobalEventRender.js')).renderGlobalEvent();
  });
  assert.equal(await choice.isDisabled(), true);
  const toggle = page.locator('#global-event-toggle');
  await toggle.focus();
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.evaluate(async () => {
    const state = (await import('/clientState.js')).state;
    state.globalEvent = { ...state.globalEvent, phase: 'recovery' };
    (await import('/clientGlobalEventRender.js')).renderGlobalEvent();
  });
  assert.equal(await page.locator('#global-event-rounds').textContent(), 'RECOVERY · EFFECTS TAPERING');
  assert.equal(await page.locator('[data-global-choice]').count(), 0);
  return clips;
}

async function join(page, name, code) {
  await page.locator('#home-alias').fill(name);
  await page.locator('#join-code-btn').click();
  await page.locator('#room-join').fill(code);
  await page.locator('#join-nickname').fill(name);
  await page.locator('#join-room-submit').click();
  await page.locator('#setup-start-btn').click();
}

// This is an ordinary client resync, the same request used after reconnect.
// Both clients currently get vote state from the subsequent room snapshot,
// not the smaller vote-only notice. Do not mask that distinction in the log.
async function awaitBallot(players, status) {
  const uiAtNotice = [];
  for (const page of players) {
    await page.waitForFunction(status => window.__qaVoteNotices.includes(status), status);
    uiAtNotice.push(await page.locator('[data-votekick-label]').innerText({timeout:150}).catch(()=>''));
  }
  await Promise.all(players.map(async page => {
    const response = await page.evaluate(async () => {
      const { emitServer } = await import('/clientSocketAdapter.js');
      return new Promise(resolve => emitServer('restore-session', {}, resolve));
    });
    assert.equal(response.success, true);
    await page.locator('[data-votekick-label]').filter({ hasText: status.toUpperCase() }).waitFor();
  }));
  return uiAtNotice;
}

async function captureBallot(viewport, seats, status) {
  if (!artifacts) return;
  for (const [index,role] of ['host','voter','target'].slice(0, seats.length).entries()) {
    const page = seats[index];
    await page.mouse.move(8, 8);
    await page.locator('#room-votekick-host').screenshot({
      path: resolve(artifacts, `${viewport.width}-ballot-${status}-${role}.png`),
      animations: 'disabled',
    });
  }
}

async function setUpVoteRoom([host, guest, target], code) {
  const seats = [host, guest, target];
  for (const page of seats) await page.evaluate(async () => {
    window.__qaVoteNotices = [];
    (await import('/clientSocketAdapter.js')).socket.on('room-votekick-update', ({vote}) => window.__qaVoteNotices.push(vote.status));
  });
  await host.locator('#home-alias').fill('MARLOW');
  await host.locator('#open-create-btn').click();
  await host.locator('#room-create-name').fill('QA event ballot');
  await host.locator('#room-create-visibility-selector [data-vis="private"]').click();
  await host.locator('#room-create-code').fill(code);
  await host.locator('#room-create-btn').click();
  await host.locator('#setup-start-btn').click();
  await join(guest, 'JUNO', code);
  await join(target, 'PIP', code);
  if (passingBallot) {
    await host.locator('#player-list [data-player-id]').filter({ hasText:'PIP' }).waitFor();
    await guest.locator('#lobby-ready-btn').click();
    await target.locator('#lobby-ready-btn').click();
    await host.locator('#lobby-start-btn:not([disabled])').click();
    await host.locator('#view-game').waitFor();
    await host.locator('#roll-btn:not([disabled])').waitFor();
  }
}

async function openVoteConfirmation(host) {
  await host.locator('#player-list [data-player-id]').filter({ hasText: 'PIP' }).click();
  await host.locator('[data-player-action="vote-kick"]').click();
  // Close the invoking profile sheet before operating the board rail.
  const close = host.locator('#player-modal-close');
  if (await close.isVisible()) await close.click();
}

async function startConfirmedBallot(host, viewport) {
  await openVoteConfirmation(host);
  const panel = host.locator('#room-votekick-host');
  assert.match(await panel.innerText(), /Remove PIP\?/i);
  if (passingBallot) await captureBallot(viewport,[host],'confirm');
  await panel.locator('[data-votekick-action="cancel"]').click();
  assert.equal(await panel.isHidden(), true);
  await openVoteConfirmation(host);
  await panel.locator('[data-votekick-action="start"]').click();
  return panel;
}

async function castGuestBallot(viewport, [host, guest, target], panel) {
  const seats = [host, guest, target];
  const openAtNotice = await awaitBallot(seats, 'open');
  if (!passingBallot) await captureBallot(viewport, seats, 'open');
  assert.equal(await panel.locator('[data-votekick-yes]').innerText(), '1');
  assert.equal(await panel.locator('[data-votekick-needed]').innerText(), '2');
  assert.equal(await target.locator('[data-votekick-choice]').count(), 0);
  assert.match(await target.locator('[data-votekick-note]').innerText(), /about you/);
  const ballot = guest.locator(passingBallot ? '[data-votekick-choice="yes"]' : '[data-votekick-choice="no"]');
  await ballot.focus();
  await ballot.click();
  return openAtNotice;
}

async function verifyPassedBallot(viewport, [host, guest, target], openAtNotice) {
  const passedAtNotice = await awaitBallot([host,guest], 'passed');
  await captureBallot(viewport,[host,guest],'passed');
  for (const page of [host,guest]) {
    assert.equal(await page.locator('[data-votekick-yes]').innerText(),'2');
    assert.match(await page.locator('[data-votekick-consequence]').innerText(),/settling this seat/);
    await page.locator('[data-votekick-action="dismiss"]').click();
    assert.equal(await page.locator('#room-votekick-host').isHidden(),true);
  }
  const targetRestored = await target.evaluate(async () => {
    const { emitServer } = await import('/clientSocketAdapter.js');
    return new Promise(resolve => emitServer('restore-session',{},resolve));
  });
  assert.notEqual(targetRestored.success,true,'the removed seat does not restore');
  await host.locator('#roll-btn:not([disabled])').click();
  await host.locator('#hud-choice-buy:visible,#choice-buy:visible').first().waitFor();
  rows.push({width:viewport.width,openAtNotice,passedAtNotice,
    realRoom:'Three live seats; cancellation, confirmation, two-thirds vote, target seat removed; next roll and buy window still work.'});
}

async function verifyFailedBallot(viewport, seats, openAtNotice) {
  const failedAtNotice = await awaitBallot(seats, 'failed');
  await captureBallot(viewport, seats, 'failed');
  for (const p of seats) {
    assert.equal(await p.locator('[data-votekick-no]').innerText(), '1');
    assert.match(await p.locator('[data-votekick-consequence]').innerText(), /without removing/);
    await p.locator('[data-votekick-action="dismiss"]').click();
    assert.equal(await p.locator('#room-votekick-host').isHidden(), true);
  }
  rows.push({ width: viewport.width, openAtNotice, failedAtNotice, realRoom: 'Three seats; cancelled, started, target excluded, 1 yes + 1 no; failed and dismissed by all three' });
}

async function roomJourney(viewport) {
  const modes = passingBallot ? ['react', 'legacy', 'legacy'] : ['react', 'react', 'legacy'];
  const seats = await Promise.all(modes.map(mode => seat(viewport, mode)));
  const [host] = seats;
  const code = (passingBallot ? 'PV' : 'EV') + viewport.width;
  try {
    await setUpVoteRoom(seats, code);
    const panel = await startConfirmedBallot(host, viewport);
    const openAtNotice = await castGuestBallot(viewport, seats, panel);
    if (passingBallot) await verifyPassedBallot(viewport, seats, openAtNotice);
    else await verifyFailedBallot(viewport, seats, openAtNotice);
  } finally {
    await Promise.all(seats.map(page => page.close()));
  }
}

try {
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }]) {
    const clips = {};
    if (!process.env.POORUP_QA_BALLOTS_ONLY) for (const mode of ['legacy', 'react']) {
      const page = await seat(viewport, mode, mode === 'legacy' ? legacyUrl : url);
      try { clips[mode] = await eventFixture(page, mode, viewport.width); }
      finally { await page.close(); }
    }
    if (!process.env.POORUP_QA_BALLOTS_ONLY) for (const key of ['compact', 'expanded']) {
      assert.ok(clips.legacy[key].equals(clips.react[key]), 'Event ' + key + ' differed at ' + viewport.width);
    }
    if (!process.env.POORUP_QA_BALLOTS_ONLY) rows.push({ width: viewport.width, eventFixture: 'pixels matched (expanded and compact); keyboard, focus, receipt and recovery passed' });
    await roomJourney(viewport);
    console.log(JSON.stringify(rows.at(-1)));
  }
  assert.deepEqual(errors, [], 'Browser runtime errors');
  console.log(JSON.stringify(rows));
} finally { await browser.close(); }
