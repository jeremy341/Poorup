import assert from 'node:assert/strict';

// Raw error codes: friendly text, server sentences untouched.
const { friendlyActionError } = await import('./clientActionErrorCopy.js');
for (const code of ['OPTION_TERMS_SERVER_REQUIRED', 'REQUEST_ID_EXPIRED', 'MAINTENANCE_DRAINING', 'DELETION_IN_PROGRESS', 'RECOVERY_MAIL_UNAVAILABLE']) {
  const text = friendlyActionError(code);
  assert.notEqual(text, code);
  assert.doesNotMatch(text, /[A-Z]{3,}_[A-Z_]+/, `${code} must not leak through`);
}
assert.equal(friendlyActionError('OPTION_TERMS_SERVER_REQUIRED'), "Options aren't available on this table yet.");
assert.equal(friendlyActionError('Resolve the open sponsorship before managing this property.'), 'Resolve the open sponsorship before managing this property.');
assert.doesNotMatch(friendlyActionError('Another trade is already pending.'), /Another trade is already pending/);
assert.match(friendlyActionError('You cannot message a blocked player in this room.'), /Room chat is paused/);
assert.equal(friendlyActionError(''), '');
console.log('PASS rawServerCodesBecomeFriendlyCopy');

// The chat draft survives a failed send and clears only on acknowledgement.
const { createChatSender } = await import('./clientChatSend.js');
function chatHarness(respond) {
  const input = { value: '  hello table  ' };
  const sent = [];
  const acks = [];
  const deadlines = [];
  const sender = createChatSender({
    getInput: () => input,
    canSend: () => true,
    send: (text, done) => { sent.push(text); if (respond) done(respond); else acks.push(done); },
    schedule: run => deadlines.push(run),
    cancel: () => {},
  });
  return { input, sent, acks, deadlines, sender, submit: () => sender({ preventDefault() {} }) };
}
{
  const failed = chatHarness({ success: false, error: 'Please wait before sending another message.' });
  failed.submit();
  assert.equal(failed.input.value, '  hello table  ', 'a rejected send keeps the draft');
  const ok = chatHarness({ success: true });
  ok.submit();
  assert.equal(ok.input.value, '', 'an acknowledged send clears the input');
  const pending = chatHarness(null);
  pending.submit();
  assert.equal(pending.input.value, '  hello table  ', 'the draft stays until the server answers');
  pending.submit();
  assert.deepEqual(pending.sent, ['hello table'], 'no duplicate send while waiting');
  pending.input.value = 'something newer';
  pending.acks[0]({ success: true });
  assert.equal(pending.input.value, 'something newer', 'newer typing is never wiped by an old ack');
}
{
  const retry = chatHarness(null);
  retry.submit();
  retry.deadlines[0]();
  assert.equal(retry.submit(), true, 'timeout permits a retry');
  retry.acks[0]({ success: true });
  assert.equal(retry.input.value, '  hello table  ', 'an expired ACK cannot clear the retry');
  assert.equal(retry.submit(), false, 'the retry stays locked until its own ACK');
  retry.acks[1]({ success: true });
  assert.equal(retry.input.value, '');
}
console.log('PASS chatDraftSurvivesFailedSend');

