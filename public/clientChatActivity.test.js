import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [state, socketEntry, sync, tableComms, tableEffects, socketComposition] = await Promise.all([
  readFile(new URL('./clientState.js', import.meta.url), 'utf8'),
  readFile(new URL('./clientSocketListeners.js', import.meta.url), 'utf8'),
  readFile(new URL('../client-v2/src/gameplay/stateSync.ts', import.meta.url), 'utf8'),
  readFile(new URL('../client-v2/src/gameplay/tableCommunication.ts', import.meta.url), 'utf8'),
  readFile(new URL('../client-v2/src/gameplay/socketEffects.ts', import.meta.url), 'utf8'),
  readFile(new URL('../client-v2/src/gameplay/socketComposition.ts', import.meta.url), 'utf8'),
]);
const socket = [socketEntry, tableEffects, socketComposition].join('\n');

function test(name, run) { run(); console.log(`PASS ${name}`); }
test('removesGenericStartupChatLines', () => {
  assert.doesNotMatch(state, /TABLE OPENED\. CHOOSE YOUR APPEARANCE|JOIN A ROOM TO GET STARTED/);
});
test('keepsHumanAndIntentionalBotMessagesWithSender', () => {
  assert.match(socket, /socket\.on\("chat-message", onChatMessage\)/);
  assert.match(socket, /findChatSender\(nickname, senderId\)/);
  assert.match(socket, /host\.say\(text, sender/);
});
test('routesBotDiagnosticsAndConnectionChangesOutOfChat', () => {
  assert.doesNotMatch(socket, /host\.say\(`\$\{status\.nickname\} chose/);
  assert.match(socket, /setConnectionStatus\("reconnecting", true\)/);
  assert.match(tableComms, /function setConnectionStatus[\s\S]*?!changed \|\| !announce[\s\S]*?ports\.announceSystemLine\(message\)/);
});
test('preservesSingleActivityEntryForFeedBackedSystemNotice', () => {
  assert.match(state, /activityNotices: \[\]/);
  assert.match(sync, /function syncLog/);
  assert.match(sync, /projectRoomActivity\(game\.feed, state\.activityNotices\)/);
  assert.match(socket, /routeActivityNotice/);
});
test('lifecycleNoticesReachActivityAndFeedBackedNoticesAreNotEmittedTwice', () => {
  assert.match(socket, /host\.addActivityNotice\(text\)/);
  assert.doesNotMatch(socket, /system-message"\s*,\s*\(\{ text \}\) => \{ host\.say/);
});
