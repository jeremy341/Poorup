// Exercise the actual production bootstrap without touching a deployed server.
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
const dir = await mkdtemp(path.join(os.tmpdir(), 'poorup-ts-boot-'));
const child = fork('server/typed/bootstrap.js', [], {
  env: { ...process.env, NODE_ENV: 'test', PORT: '0', POORUP_DATA_DIR: dir },
  execArgv: ['--import', path.resolve('qa/client-parity/loopback-only.mjs')], silent: true
});
let socket;
try {
  const address = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('boot timeout')), 15000);
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`server exited ${code}`)));
    child.on('message', msg => { if (msg.kind === 'ready') { clearTimeout(timer); resolve(msg.address); } });
  });
  const base = `http://127.0.0.1:${address.port}`;
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  const home = await fetch(base);
  assert.equal(home.status, 200);
  const expectedReact = String(process.env.POORUP_CLIENT_RENDERER || '').trim().toLowerCase() !== 'legacy';
  assert.equal((await home.text()).includes('data-poorup-client-default="react"'), expectedReact);
  const rules = await fetch(`${base}/rules`);
  assert.equal(rules.status, 200);
  const rulesHtml = await rules.text();
  assert.equal(rulesHtml.includes('data-poorup-client-default="react"'), expectedReact);
  assert(rulesHtml.includes('How to play Poorup'), 'rules page keeps its server-rendered content');
  socket = io(base, { reconnection: false, transports: ['websocket'] });
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  const result = await socket.timeout(4000).emitWithAck('create-room', { clientId:'runtime-host', nickname:'Runtime', visibility:'private', roomCode:'BOOT01' });
  assert.equal(result?.success, true, JSON.stringify(result));
  console.log('TS bootstrap HTTP health, page and live Socket.IO room creation passed');
} finally {
  socket?.disconnect();
  child.kill('SIGKILL');
  await new Promise(resolve => child.once('exit', resolve));
  await rm(dir, {recursive:true, force:true});
}
