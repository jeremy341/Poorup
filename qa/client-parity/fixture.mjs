import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const forever = ms => AbortSignal.timeout(ms);
export const repo = path.resolve(process.env.POORUP_QA_CHECKOUT || fileURLToPath(new URL('../..',import.meta.url)));
const hook = fileURLToPath(new URL('./loopback-only.mjs', import.meta.url));

function onceMessage(child, kind, timeout = 20_000) {
  return new Promise((resolve, reject) => {
    const clear = () => { clearTimeout(timer); child.off('message', got); child.off('exit', died); child.off('error', failed); };
    const got = msg => { if (msg.kind === kind) {clear();resolve(msg);} };
    const died = (code, signal) => {clear(); reject(new Error(`Server exited (${code || signal || 0}) before ${kind}`)); };
    const failed = error => {clear(); reject(error);};
    const timer = setTimeout(()=>failed(Error(`Server did not report ${kind}`)), timeout);
    child.on('message',got); child.once('exit',died); child.once('error',failed);
  });
}

export async function serverFixture({ checkout=repo, dice=null, neutralMarket=false, cardIndex=null, electionSample=false, diceMatchEpoch=null } = {}) {
  const temp = await mkdtemp(path.join(tmpdir(), 'poorup-room-qa-'));
  // No parent POORUP_* variables or credentials are inherited. Keep the
  // regular socket budgets. The child binds only to a loopback ephemeral port.
  const env = {
    PATH:process.env.PATH, NODE_ENV:'test', TZ:'UTC', PORT:'0',
    POORUP_DATA_DIR:temp,
    ...(neutralMarket ? { POORUP_QA_NEUTRAL_MARKET:'1' } : {}),
    ...(dice ? { POORUP_QA_DICE:JSON.stringify(dice) } : {}),
    ...(cardIndex === null ? {} : { POORUP_QA_CARD_INDEX:String(cardIndex) }),
    ...(electionSample ? { POORUP_QA_ELECTION_SAMPLE:'1' } : {}),
    ...(diceMatchEpoch === null ? {} : { POORUP_QA_DICE_MATCH_EPOCH:String(diceMatchEpoch) }),
  };
  const entry = 'server/server.js';
  const child = fork(path.resolve(checkout, entry), [], {cwd:checkout,env,execArgv:['--import',pathToFileURL(hook).href],silent:true});
  const stopped = new Promise(resolve=>child.once('exit',resolve));
  let logs = '';
  for(const stream of [child.stdout,child.stderr]) stream.on('data',d=>{logs=(logs+d).slice(-4096);});
  const close = async () => {
    if (child.exitCode == null && child.signalCode == null) child.kill('SIGKILL');
    await stopped; await rm(temp,{recursive:true,force:true});
  };
  try {
    const {address} = await onceMessage(child, 'ready');
    assert.equal(address.address,'127.0.0.1'); const url = `http://127.0.0.1:${address.port}`;
    assert.equal((await fetch(url+'/healthz',{signal:forever(3000)})).status,200);
    return {url, close};
  } catch(error) {
    await close(); throw new Error(`${error.message}\n${logs}`,{cause:error});
  }
}
