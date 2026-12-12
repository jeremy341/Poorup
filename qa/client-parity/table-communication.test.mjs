import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTableCommunication } from '../../public/typed-client/gameplay/tableCommunication.js';
import { createTableSnapshotHost } from '../../public/typed-client/gameplay/tableSnapshotHost.js';

const who = { name: 'IVY', textColor: '#787878' };
const escape = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function harness(options = {}) {
  const calls = [], scheduled = new Map(), selectors = new Map();
  function node(selector, fields = {}) {
    const classes = new Set(['is-hidden']);
    const element = {
      ...fields,
      classList: { add: cls => classes.add(cls), remove: cls => classes.delete(cls), contains: cls => classes.has(cls) },
      addEventListener(event, callback) { scheduled.set(selector + ':' + event, callback); },
      focus: () => calls.push('focus moved'),
    };
    selectors.set(selector, element);
    return element;
  }
  const parseRows = html => Array.from(html.matchAll(/<p class="t-body chat-line".*?<\/p>/g), ([markup]) => ({
    markup, remove() { rows.splice(rows.indexOf(this), 1); },
  }));
  let rows = [];
  let scrollTop = 0;
  let replaces = 0;
  const appended = [];
  const body = node('#chat-body');
  Object.defineProperties(body, {
    scrollHeight: { configurable: true, get: () => rows.length * 22 },
    clientHeight: { get: () => 110 },
    scrollTop: { get: () => scrollTop, set: value => { scrollTop = Math.max(0, Math.min(value, body.scrollHeight - body.clientHeight)); } },
    childElementCount: { get: () => rows.length }, firstElementChild: { get: () => rows[0] },
    innerHTML: { set: value => { replaces++; rows = parseRows(value); } },
  });
  body.insertAdjacentHTML = (position, html) => {
    assert.equal(position, 'beforeend');
    const fresh = parseRows(html);
    appended.push(fresh.length);
    rows.push(...fresh);
  };
  const button = node('#chat-new-message');
  const input = node('#chat-input', { value: '', disabled: false, placeholder: '' });
  const send = node('#chat-send', { disabled: false });
  const status = node('origin');
  const state = {
    clientId: 'local', roomCode: 'ROOM01', phase: 'playing', players: [{ clientId: 'local' }],
    messages: [], log: [], lastGameFeed: [{ text: 'feed' }], activityRoomCode: 'ROOM01', activityNotices: [],
    connectionStatus: 'connecting', lastConnectionAnnouncement: '',
  };
  const step = name => (...args) => { calls.push([name, ...args]); };
  const expectTypes = { connecting: 'CONNECTING…', reconnecting: 'RECONNECTING…', online: 'ONLINE', offline: 'OFFLINE' };
  const controller = createTableCommunication(state, {
    document: { querySelector: selector => selectors.get(selector) || null },
    connectionCopy: expectTypes, escape,
    renderChatFeed: options.react || (() => false), renderChatDock: step('render dock'),
    renderConnectionStatus: step('connection'), renderHomeSignals: step('signals'), refreshHomeDirectory: step('directory'),
    announceSystemLine: step('announce'), syncLog: step('merge game feed'),
    captureActionStatusNode: () => status, reportChatError: step('error'), emit: step('wire'),
    now: () => 12345, random: () => 0.25,
  });
  controller.bindChatScroll();
  return { calls, controller, state, body, button, input, send, status, appended, rows: () => rows,
    replaces: () => replaces, trigger: (selector,event) => scheduled.get(selector + ':' + event)() };
}

test('original renderer retains its mounted off-bottom window, then appends just one row and trims on choice', () => {
  const q = harness();
  for (let i=1;i<=60;i++) q.controller.say('Message ' + i, who);
  q.controller.renderChat();
  assert.equal(q.replaces(), 1);
  assert.equal(q.body.scrollTop, 60 * 22 - q.body.clientHeight);
  const oldRows = [...q.rows()];
  q.body.scrollTop = 240;
  q.controller.say('One new & <label>', who);
  q.controller.renderChat();
  assert.equal(q.body.scrollTop, 240);
  assert.deepEqual(q.rows(), oldRows);
  assert.equal(q.button.classList.contains('is-hidden'), false);
  assert(!q.calls.includes('focus moved'));
  q.trigger('#chat-new-message', 'click');
  assert.equal(q.replaces(), 1);
  assert.deepEqual(q.appended, [1]);
  assert.equal(q.rows().length, 60);
  assert.equal(q.rows()[0], oldRows[1]);
  assert.match(q.rows().at(-1).markup, /One new &amp; &lt;label>/);
  assert.equal(q.button.classList.contains('is-hidden'), true);
  assert.equal(q.body.scrollTop, q.body.scrollHeight - q.body.clientHeight);
});

test('scrolling to the bottom follows pending messages through the React projection with the exact tail index', () => {
  const rendered = [];
  const q = harness({ react: (_body, recent, tail) => { rendered.push([recent,tail]); return true; } });
  for (let i=1;i<=60;i++) q.controller.say('Message ' + i, who);
  q.controller.renderChat();
  assert.equal(rendered[0][1], -1);
  const tail = rendered[0][0].at(-1);
  Object.defineProperty(q.body, 'scrollHeight', { get: () => 2000, configurable: true });
  q.body.scrollTop = 10;
  q.controller.say('Newest', who);
  q.controller.renderChat();
  assert.equal(rendered.length, 1);
  q.body.scrollTop = 1890;
  q.trigger('#chat-body', 'scroll');
  assert.equal(rendered.length, 2);
  assert.equal(rendered[1][1], 58);
  assert.equal(rendered[1][0][58], tail);
  assert.equal(rendered[1][0][59].text, 'Newest');
  assert.equal(q.button.classList.contains('is-hidden'), true);
  assert.equal(q.replaces(), 0);
});

test('room change replaces previous transcript; stored chat is bounded and system notices never enter it', () => {
  const q = harness();
  q.controller.say('System lifecycle copy with no sender');
  for (let i=1;i<=81;i++) q.controller.say('Note ' + i, who);
  assert.equal(q.state.messages.length, 80);
  assert.equal(q.state.messages[0].text, 'Note 2');
  q.controller.renderChat();
  assert.equal(q.rows().length, 60);
  const previous = q.rows();
  q.state.roomCode = 'OTHER2';
  q.state.messages = [{ text: 'Imported system row', system: true }];
  q.controller.renderChat();
  assert.notEqual(q.rows(), previous);
  assert.equal(q.replaces(), 2);
  assert.match(q.rows()[0].markup, /» .*Imported system row/);
  assert(!q.calls.some(([what]) => what === 'announce'));
});

test('activity and request IDs use the existing bounded state and connection reports remain outside chat', () => {
  const q = harness();
  q.state.activityRoomCode = 'OLD123';
  q.state.activityNotices = [{ id: 'old', text: 'Old activity' }];
  q.controller.addActivityNotice('   ');
  assert.equal(q.state.activityRoomCode, 'OLD123');
  q.controller.recordActivity('  Seat restored  ');
  assert.deepEqual(q.state.activityNotices, [{ id: '12345-9', text: 'Seat restored', timestamp: 12345 }]);
  for (let i=0;i<42;i++) {
    q.controller.addActivityNotice('Notice ' + i);
    q.controller.record('Log ' + i);
  }
  assert.equal(q.state.activityNotices.length, 40);
  assert.deepEqual(q.state.activityNotices.slice(0,1).map(notice => notice.text), ['Notice 41']);
  assert.equal(q.state.log.length, 40);
  assert.deepEqual(q.calls.find(([what]) => what === 'merge game feed'), ['merge game feed', { feed: q.state.lastGameFeed }]);
  assert.equal(q.controller.createRequestId('roll'), 'local:roll:12345:9');
  assert.equal(q.controller.createRequestId(), 'local:action:12345:9');
  q.calls.length = 0;
  q.controller.setConnectionStatus('reconnecting', true);
  q.controller.setConnectionStatus('reconnecting', true);
  q.controller.setConnectionStatus('online', true);
  assert.deepEqual(q.calls, [
    ['connection'], ['signals'], ['directory'], ['announce','Table connection reconnecting….'],
    ['connection'], ['signals'], ['directory'],
    ['connection'], ['signals'], ['directory'], ['announce','Live table connection restored.'],
  ]);
  assert.equal(q.state.messages.length, 0);
});

test('composer follows membership for wire, trims one draft and reports a refusal at the action before settlement', () => {
  const q = harness();
  q.state.phase = 'home';
  q.state.players = [];
  q.controller.renderChat();
  assert(q.input.disabled && q.send.disabled);
  assert.equal(q.input.placeholder,'Join the room to chat…');
  q.input.value = '  No seat yet  ';
  assert.equal(q.controller.onChatFormSubmit(), false);
  q.state.phase = 'playing';
  q.state.players = [{ clientId: 'local' }];
  q.controller.renderChat();
  assert.equal(q.input.disabled || q.send.disabled,false);
  assert.equal(q.input.placeholder,'Say something…');
  assert.equal(q.controller.onChatFormSubmit(), true);
  const sent = q.calls.findLast(([tag]) => tag === 'wire');
  assert.deepEqual(sent.slice(0,3),['wire','send-chat',{ text:'No seat yet' }]);
  assert.equal(q.controller.onChatFormSubmit(), false);
  const refused = { success:false, error:'Try again' };
  sent[3](refused);
  assert.deepEqual(q.calls.at(-1),['error',refused,'Message could not be sent.',q.status]);
  assert.equal(q.input.value,'  No seat yet  ');
  assert.equal(q.controller.onChatFormSubmit(),true);
  q.calls.findLast(([tag])=>tag==='wire')[3]({ success:true });
  assert.equal(q.input.value,'');
});

test('checked snapshot effects preserve real surface order, update focus target, notify without modal and cancel all pieces', () => {
  const calls = [], selectors = new Map();
  const next = [];
  const note = name => (...args) => calls.push([name,...args]);
  const button = {};
  selectors.set('#game-retire-btn',button);
  const phase = visible => ({ classList: { contains: cls => cls === 'is-hidden' && !visible } });
  selectors.set('#view-game',phase(true));
  selectors.set('#bankruptcy-modal',phase(false));
  const host = createTableSnapshotHost({
    document:{ querySelector: selector => selectors.get(selector) || null }, players:()=>[{ id:'p1' },{ id:'p2' }],
    nextFrame: callback => next.push(callback),
    setConnectionStatus:note('connection'), showView:note('view'), renderAll:note('render'),
    startPieceWalk:note('start piece walk'), openBankruptcyModal:note('show debt'), showGameOver:note('results'),
    renderAuction:note('render auction'), openSurface:note('open'), startAuctionTimer:note('start timer'),
    closeSurface:note('close'), stopAuctionTimer:note('stop timer'), hideSurfaceResolved:note('resolve'),
    refreshDebtDecision:note('debt'), closeOfferIfWithdrawn:note('offer'), placePieces:note('place pieces'),
    rebuildBoard:note('rebuild'), playSound:note('sound'), showDiceRollTotal:note('dice'),
    announceSocialNotification:note('toast'), cancelPieceWalk:note('cancel piece'),
  });
  assert(host.gameViewVisible());
  selectors.set('#view-game',phase(false));
  assert.equal(host.gameViewVisible(),false);
  assert.equal(host.retireButton(),button);
  assert(host.bankruptcyHidden());
  host.openAuctionSurface();
  host.closeAuctionSurface();
  const bankruptcyCard = { getAttribute: name => name === 'data-bankruptcy-mode' ? mode : null };
  let mode = 'retirement';
  selectors.set('#bankruptcy-card', bankruptcyCard);
  host.hideBankruptcyModal();
  assert.equal(calls.some(([step]) => step === 'resolve'), false, 'debt-free snapshots leave retirement open');
  mode = 'payment';
  host.hideBankruptcyModal();
  host.refreshDebtDecision();
  host.syncOfferSurface();
  host.placePiecesSoon();
  assert.equal(calls.some(([step])=>step === 'place pieces'),false);
  next[0]();
  host.announceDiceRoll(5);
  host.noticeContractOffer({ id:'offer-1' },'RHEA');
  host.cancelPieceMovement();
  assert.deepEqual(calls, [
    ['render auction'],['open','#auction-modal','#auction-close'],['start timer'],
    ['stop timer'],['close','#auction-modal'],['resolve','#bankruptcy-modal'],['debt'],['offer'],['place pieces'],
    ['sound','thud'],['dice',5],
    ['toast',{ title:'CONTRACT OFFER',body:'RHEA sent you a contract offer. Open Finance, then Needs You, to respond.' }],
    ['cancel piece','p1'],['cancel piece','p2'],
  ]);
});
