import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { configureComputerProfile, openComputerProfile } from '../../public/clientComputerProfile.js';

test('Home Entry preserves its established browser addresses and registration order', async () => {
  const script = await readFile(new URL('../../public/clientHomeEntryBindings.js', import.meta.url), 'utf8');
  assert.match(script, /^\/\/ Generated from client-entry\/clientHomeEntryBindings\.ts/);
  assert.deepEqual([...script.matchAll(/^import .+ from "([^"]+)";/gm)].map(([,path]) => path), [
    './clientRenderer.js', './clientRoomJoinView.js', './clientState.js', './clientSanitize.js',
    './clientProfileRender.js', './typed-client/desktop/homeEntry.js',
  ]);
  assert.match(script, /export function bindHomeEntry\(\{ enterParlor \}\) \{/);
});

test('the computer-profile facade retains configured hooks and uses the latest hooks when an asynchronous reply arrives', () => {
  const requests = [], currentProfiles = [], staleProfiles = [], notices = [];
  let receive;
  configureComputerProfile({
    emit: (name, payload, callback) => { requests.push([name,payload]); receive = callback; },
    showProfile: profile => staleProfiles.push(profile),
    notice: message => notices.push(message),
  });
  openComputerProfile('brass-ledger');
  configureComputerProfile({ showProfile: profile => currentProfiles.push(profile) });
  receive({ success:true, profile:{ id:'brass-ledger', name:'Brass Ledger', difficulty:'table', gamesPlayed:'5', wins:'2',
    unlocked:[{achievementId:'first-game'},{achievementId:'first-game'}] }, matches:[] });
  assert.deepEqual(requests, [['get-computer-profile',{personaId:'brass-ledger'}]]);
  assert.deepEqual(staleProfiles, []);
  assert.deepEqual(currentProfiles, [{
    id:'brass-ledger', name:'Brass Ledger', difficulty:'table', gamesPlayed:5, wins:2,
    unlockedIds:new Set(['first-game']), matches:[],
  }]);

  openComputerProfile('bailiff-bob');
  receive({ success:false, error:'Computer player not found.' });
  openComputerProfile('lady-luck');
  receive(null);
  assert.deepEqual(requests.slice(1), [
    ['get-computer-profile',{personaId:'bailiff-bob'}], ['get-computer-profile',{personaId:'lady-luck'}],
  ]);
  assert.deepEqual(notices, ['Computer player not found.', 'Computer player could not be opened.']);
  assert.equal(currentProfiles.length, 1);
});
