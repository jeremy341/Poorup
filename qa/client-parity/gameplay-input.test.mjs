import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActionFeedback } from '../../client-v2/src/gameplay/actionFeedback.ts';
import { createTableInput } from '../../client-v2/src/gameplay/tableInput.ts';
import { friendlyActionError } from '../../public/clientActionErrorCopy.js';

test('a failed ACK stays with the original control and speaks once', () => {
  const announcer = { textContent: '' };
  const statuses = [], wire = [];
  const samePanel = { append: status => { status.isConnected = true; statuses.push(status); } };
  const control = { closest: () => samePanel };
  const document = { activeElement: control, querySelector: key => key === '#error-announcer' ? announcer : null,
    createElement(tag) {
      assert.equal(tag,'p');
      return { attrs: {}, textContent: '', hidden: false, setAttribute(name,value) { this.attrs[name] = value; } };
    },
  };
  const feedback = createActionFeedback(document, { friendlyActionError, emit: (...args) => wire.push(args) });
  feedback.emitWithChatError('pay-jail-fine',{},'Fallback');
  document.activeElement = { closest: () => assert.fail('an ACK must not capture the new focused control') };
  const [event,payload,ack] = wire[0];
  assert.equal(event,'pay-jail-fine');
  assert.deepEqual(payload,{});
  assert.equal(statuses.length,1);
  const [first] = statuses;
  assert.equal(first.className,'action-status t-micro');
  assert.deepEqual(first.attrs,{'aria-live':'off','aria-atomic':'true'});
  assert.equal(first.hidden,true);
  ack({success:false,error:'REQUEST_ID_EXPIRED'});
  assert.equal(first.hidden,false);
  assert.equal(first.textContent,'That action already went through or timed out. Check the table and try again.');
  assert.equal(announcer.textContent,first.textContent);
  assert.equal(feedback.captureActionStatusNode(control),first);
  assert.equal(first.hidden,true);
  assert.equal(first.textContent,'');
  feedback.reportChatError({success:true},'Must not show',first);
  assert.equal(first.hidden,true);
  first.isConnected = false;
  assert.notEqual(feedback.captureActionStatusNode(control),first);
  assert.equal(statuses.length,2);
  assert.equal(feedback.captureActionStatusNode(null),null);
});

function inputHarness(react = false) {
  const state = { phase: 'playing', globalEventVotePending: false };
  const calls = [], timers = new Map(), elements = new Map();
  let nextTimer = 1;
  const click = (key,target) => {
    const node = elements.get(key);
    node.listeners.get('click')?.({currentTarget:node,target:target ?? node});
  };
  for (const id of ['#brand-home','#topnav-room-copy','#lobby-invite-copy','#hud-cash-action','#global-event-banner','#lobby-start-btn',
    '#turn-coach-close','#player-list','#pay-jail-fine','#use-jail-free','#board-frame','#roll-btn','#open-flight-desk']) {
    const listeners = new Map();
    elements.set(id,{listeners,disabled:false,addEventListener:(event,listener)=>listeners.set(event,listener)});
  }
  const listeners = new Map();
  const status = {};
  const window = {
    ResizeObserver: class { constructor(cb) { this.cb=cb; } observe(frame) { assert.equal(frame,elements.get('#board-frame')); listeners.set('observed',this.cb); } },
    addEventListener: (event,listener) => listeners.set(event,listener),
  };
  const document = { querySelector: id => elements.get(id) || null };
  const add = label => (...args) => calls.push([label,...args]);
  const controller = createTableInput(state,{
    document,window,hasHudRenderer:()=>react,
    leaveRoomForHome:add('leave'),copyRoomCode:add('copy'),openWallet:add('wallet'),startGame:add('start'),
    dismissTurnCoach:add('coach'),addComputerPlayer:add('computer'),primaryTurnAction:add('primary'),
    openFlightDesk:add('flight'),placePieces:add('pieces'),captureActionStatusNode:()=>status,
    emitWithChatError:add('action'),emitVote:add('vote'),warnGlobalEvent:add('warn'),
    reportChatError:add('ack'),renderGlobalEvent:add('paint'),
    schedule:(callback,delay)=>{assert.equal(delay,8000);const timer=nextTimer++;timers.set(timer,callback);return timer;},
    cancel:id=>timers.delete(id),
  });
  controller.bindGameActions();
  controller.bindBoardLayout();
  return {state,controller,status,timers,elements,listeners,calls,click};
}

test('legacy HUD binds once, React takes the same actions without duplicate DOM listeners', () => {
  const legacy = inputHarness();
  legacy.click('#roll-btn');
  legacy.click('#pay-jail-fine');
  legacy.click('#use-jail-free');
  legacy.click('#open-flight-desk');
  legacy.click('#hud-cash-action');
  legacy.elements.get('#hud-cash-action').disabled = true;
  legacy.click('#hud-cash-action');
  legacy.click('#player-list',{closest:selector=>selector==='[data-add-computer]' ? {} : null});
  legacy.listeners.get('observed')();
  legacy.listeners.get('resize')();
  assert.deepEqual(legacy.calls.map(call=>call[0]),['primary','action','action','flight','wallet','computer','pieces','pieces']);
  assert.deepEqual(legacy.calls[1].slice(1),['pay-jail-fine',{},'The jail fine could not be paid.']);
  assert.deepEqual(legacy.calls[2].slice(1),['use-jail-free',{},'The card could not be used.']);
  assert.equal(legacy.calls[3][1],legacy.elements.get('#open-flight-desk'));
  const react = inputHarness(true);
  for (const id of ['#roll-btn','#pay-jail-fine','#use-jail-free','#open-flight-desk']) react.click(id);
  assert.deepEqual(react.calls,[]);
  react.controller.hudControls.onPrimary();
  react.controller.hudControls.onUseCard();
  react.controller.hudControls.onPayFine();
  react.controller.hudControls.onFlight(react.elements.get('#open-flight-desk'));
  assert.deepEqual(react.calls.map(call=>call[0]),['primary','action','action','flight']);
});

test('Election uses the same payload and ACK source, with one pending ballot and the original timeout', () => {
  const h = inputHarness(true);
  const clickChoice = id => {
    const button = { dataset:{globalChoice:id},disabled:false };
    h.click('#global-event-banner',{closest:()=>button});
    return button;
  };
  assert.equal(clickChoice('low-tax').disabled,true);
  assert.equal(clickChoice('bank-first').disabled,false);
  assert.equal(h.state.globalEventVotePending,true);
  assert.equal(h.calls.length,1);
  assert.deepEqual(h.calls[0].slice(0,3),['vote','vote-global-event',{choiceId:'low-tax'}]);
  const failure = {success:false,error:'The ballot closed.'};
  h.calls[0][3](failure);
  assert.deepEqual(h.calls.slice(1),[['ack',failure,'Your vote could not be recorded.',h.status],['paint']]);
  assert.equal(h.state.globalEventVotePending,false);
  assert.equal(h.timers.size,0);

  clickChoice('bank-first');
  h.timers.values().next().value();
  assert.equal(h.state.globalEventVotePending,false);
  assert.deepEqual(h.calls.slice(-2),[['warn','Vote timed out. The table state will refresh when the connection returns.'],['paint']]);
  clickChoice('low-tax');
  h.state.phase = 'home';
  const before = h.calls.length;
  h.timers.values().next().value();
  assert.equal(h.state.globalEventVotePending,false);
  assert.equal(h.calls.length,before,'a timeout does not repaint or warn after leaving');
});
