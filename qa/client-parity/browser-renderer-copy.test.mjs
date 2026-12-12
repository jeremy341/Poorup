import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

const roots=[fileURLToPath(new URL('../../public', import.meta.url))];
if (process.env.POORUP_RENDERER_COPY_BASELINE) roots.push(resolve(process.env.POORUP_RENDERER_COPY_BASELINE,'public'));
const load=(root,file,fixture='')=>import(pathToFileURL(resolve(root,file)).href+fixture);

test('unregistered, inherited and own non-function slots fall through without touching the model',async()=>{
  for (const dir of roots) {
    const {hasClientRenderer,renderClientSlot,installClientRenderers}=await load(dir,'clientRenderer.js','?slot=fallthrough');
    const target={}, model={get guarded(){throw Error('must not inspect the model');}};
    for (const slot of ['pageHeader','constructor','toString','__proto__']) {
      assert.equal(hasClientRenderer(slot),false);
      assert.equal(renderClientSlot(slot,target,model),false);
    }
    assert.throws(()=>installClientRenderers(null),/registered only once/);
    const provided=Object.create({inherited:()=>{throw Error('inherited renderer must not run');}});
    provided.pageHeader=true;
    Object.defineProperty(provided,'hidden',{value:()=>{throw Error('not copied');},enumerable:false});
    installClientRenderers(provided);
    for(const slot of ['pageHeader','inherited','hidden','constructor']) {
      assert.equal(hasClientRenderer(slot),false);
      assert.equal(renderClientSlot(slot,target,model),false);
    }
  }
});

test('the first registry snapshot owns invocation, identity, method receiver and synchronous precedence',async()=>{
  for (const dir of roots) {
    const {hasClientRenderer,renderClientSlot,installClientRenderers}=await load(dir,'clientRenderer.js','?slot=identity');
    const calls=[], target={}, model={}, token=Symbol('slot');
    const renderer=function(node,view){calls.push([this,node,view]); return false;};
    const provided={pageHeader:renderer,[token]:renderer};
    installClientRenderers(provided);
    provided.pageHeader=()=>{throw Error('external replacement must not run');};
    assert.throws(()=>installClientRenderers(provided),/registered only once/);
    assert.equal(hasClientRenderer('pageHeader'),true);
    assert.equal(renderClientSlot('pageHeader',null,model),false);
    assert.equal(calls.length,0);
    assert.equal(renderClientSlot('pageHeader',target,model),true,'a callable owns the slot regardless of its return value');
    assert.equal(renderClientSlot(token,target,model),true);
    assert.equal(calls.length,2);
    const [receiver,seenTarget,seenModel]=calls[0];
    assert.notEqual(receiver,provided);
    assert.equal(Object.isFrozen(receiver),true);
    assert.equal(receiver.pageHeader,renderer);
    assert.equal(calls[1][0],receiver);
    assert.equal(seenTarget,target);
    assert.equal(seenModel,model);
  }
});

test('a registered renderer error propagates intact without triggering an implicit fallback',async()=>{
  for (const dir of roots) {
    const {renderClientSlot,installClientRenderers}=await load(dir,'clientRenderer.js','?slot=failure');
    const error=Error('fixture renderer stops');
    installClientRenderers({pageHeader(){throw error;}});
    assert.throws(()=>renderClientSlot('pageHeader',{},{}),thrown=>thrown===error);
  }
});

test('known errors preserve exact player-facing wording; other tokens and literal text fall through trimmed',async()=>{
  const known={
    OPTION_TERMS_SERVER_REQUIRED:"Options aren't available on this table yet.",
    REQUEST_ID_EXPIRED:'That action already went through or timed out. Check the table and try again.',
    MAINTENANCE_DRAINING:'The parlor is restarting. New rooms are paused for a moment. Try again shortly.',
    DELETION_IN_PROGRESS:'Account deletion is already running. Give it a moment.',
    RECOVERY_MAIL_UNAVAILABLE:'The verification email could not be sent. Try again shortly.',
    'You cannot message a blocked player in this room.':'Room chat is paused for you while a blocked player is seated here.',
    'Another trade is already pending.':'Something else is waiting on the table (an auction, an offer or another deal). Finish or dismiss it first.',
  };
  for (const dir of roots) {
    const {friendlyActionError}=await load(dir,'clientActionErrorCopy.js');
    for (const [raw,expected] of Object.entries(known)) assert.equal(friendlyActionError(`  ${raw}\n`),expected);
    for (const x of ['toString','constructor','__proto__','OPTION_TERMS_SERVER_REQUIRED_EXTRA','Resolve the open sponsorship before managing this property.', '<em>Local note</em> & reason.']) {
      assert.equal(friendlyActionError(`  ${x}  `),x);
    }
    assert.equal(friendlyActionError(undefined),'');
    assert.equal(friendlyActionError(null),'');
    assert.equal(friendlyActionError(0),'0');
  }
});
