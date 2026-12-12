import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, readFile, mkdir, rename } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { io } from 'socket.io-client';

const serverFile = fileURLToPath(new URL('./server.js', import.meta.url));
const work = await mkdtemp(join(tmpdir(), 'poorup-live-round-'));
const roomsFile = join(work, 'rooms.json');
const local = '127.0.0.1';
const reap = new Set();
const sockets = new Set();
const aliceId = 'recovery_alice';
const bobId = 'recovery_bob';
const seededDraws = (faces, firstCard, electionSample) => `import crypto from "node:crypto"; const random=crypto.randomInt;
const faces=${JSON.stringify(faces)}; let roll=0;
crypto.randomInt=(min,max,...args) => min===1 && max===7 ? faces[roll++%faces.length]
  : ${firstCard} && min===0 && (max===16 || max===15) && !args.length ? 0
  : ${electionSample} && min===0 && max===1_000_000 && !args.length ? 0 : random(min,max,...args);`;

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, local, resolve); });
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return port;
}

async function boot(faces = [2, 3], { firstCard = false, electionSample = false } = {}) {
  const port = await freePort();
  const url = `http://${local}:${port}`;
  const env = { ...process.env, PORT: String(port), POORUP_DATA_DIR: work, POORUP_LIVE_ROUND_RECOVERY: 'true', NODE_ENV: 'test' };
  for (const key of ['POORUP_MAINTENANCE_MODE', 'POORUP_RELEASE_ID', 'POORUP_BACKUP_DIR']) delete env[key];
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(seededDraws(faces, firstCard, electionSample))}`, serverFile], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const stopped = new Promise(resolve => child.once('exit', (code, signal) => {
    reap.delete(child);
    resolve({ code, signal });
  }));
  reap.add(child);
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Stopped before startup: ${logs}`);
    try {
      if ((await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(500) })).ok) return { child, stopped, url, logs: () => logs };
    } catch { /* startup */ }
    await sleep(25);
  }
  throw new Error(`Timed out at startup: ${logs}`);
}

async function stop(server) {
  server.child.kill('SIGKILL');
  assert.equal((await server.stopped).signal, 'SIGKILL');
}

async function connect(server) {
  const client = io(server.url, { reconnection: false, transports: ['websocket'], timeout: 2000 });
  sockets.add(client);
  const session = { client, snapshot: null, cardReveals: [] };
  client.on('update-state', snapshot => { session.snapshot = snapshot; });
  client.on('card-reveal', reveal => session.cardReveals.push(reveal));
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('connect_error', reject);
  });
  return session;
}

const request = (session, name, payload = {}) => session.client.timeout(2500).emitWithAck(name, payload);

async function success(session, name, payload) {
  const result = await request(session, name, payload);
  assert.equal(result?.success, true, `${name}: ${JSON.stringify(result)}`);
  return result;
}

async function waitFor(session, check, max = 8000) {
  const limit = Date.now() + max;
  while (Date.now() < limit) {
    if (check(session.snapshot)) return session.snapshot;
    await sleep(20);
  }
  throw new Error(`Snapshot did not reach expected state: ${JSON.stringify(session.snapshot?.game?.auction)}`);
}

async function resolveMovement(session) {
  await waitFor(session, update => update?.game?.presentation?.readyAt > 0);
  await sleep(Math.max(0, session.snapshot.game.presentation.readyAt - Date.now()) + 25);
}

function project(session) {
  const { game } = session.snapshot;
  return {
    startedAt: game.startedAt,
    currentPlayerId: game.currentPlayerId,
    turnOrder: game.turnOrder,
    diceRollSequence: game.diceRollSequence,
    lastDice: game.lastDice,
    roundNumber: game.roundNumber,
    seats: game.players.map(player => [player.id, player.cash, player.position, player.properties]),
    ownership: game.tiles.map(tile => [tile.index, tile.ownerId ?? null]),
  };
}

async function restorePair(server, firstId = aliceId, secondId = bobId) {
  const bob = await connect(server);
  const alice = await connect(server);
  await success(bob, 'restore-session', { clientId: secondId });
  const early = await request(bob, 'roll-dice', { actionId: 'too-early' });
  assert.equal(early.code, 'ROUND_RECOVERING', 'first arrival cannot advance the match');
  await success(alice, 'restore-session', { clientId: firstId });
  await waitFor(bob, snapshot => snapshot?.game?.started && !snapshot.room.recoveringUntil);
  await waitFor(alice, snapshot => snapshot?.game?.started && !snapshot.room.recoveringUntil);
  return { alice, bob };
}

try {
  let server = await boot();
  let alice = await connect(server);
  let bob = await connect(server);
  const { roomCode } = await success(alice, 'create-room', { clientId: aliceId, nickname: 'Alice', visibility: 'private', roomCode: 'LIVE01' });
  await success(bob, 'join-room', { clientId: bobId, nickname: 'Bob', roomCode });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'start-1' });
  const alicePlayer = alice.snapshot.game.currentPlayerId;
  await success(alice, 'roll-dice', { actionId: 'roll-1' });
  await resolveMovement(alice);
  assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, 5, 'test die values land on an unowned airport');
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'buy-1' });
  await success(alice, 'end-turn', { actionId: 'end-1' });
  const before = project(alice);
  assert.notEqual(before.currentPlayerId, alicePlayer);
  assert.equal(before.ownership[5][1], alicePlayer);
  assert.equal(before.seats.find(seat => seat[0] === alicePlayer)[1], 1300);
  const stored = JSON.parse(await readFile(roomsFile, 'utf8'));
  assert.equal(stored[roomCode].snapshot.kind, 'live-round', 'written before the success ack, without waiting for a sweep');
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.deepEqual(project(alice), before, 'same ownership, balances, position, match identity, dice and next turn after SIGKILL');
  assert.deepEqual(project(bob), before, 'both players received the recovered authority');
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'buy-1' });
  assert.equal((await request(alice, 'purchase-property', { tileIndex: 6, actionId: 'buy-1' })).code, 'ACTION_ID_REUSED');
  await success(alice, 'end-turn', { actionId: 'end-1' });
  assert.deepEqual(project(alice), before, 'redelivery acknowledges without buying again or moving the turn');

  // Bob lands on the airport and must pay Alice. Force the atomic rename to
  // fail: the request must never report success, and the old checkpoint wins.
  const saved = `${roomsFile}.previous`;
  await rename(roomsFile, saved);
  await mkdir(roomsFile);
  const uncommitted = request(bob, 'roll-dice', { actionId: 'roll-2' });
  await assert.rejects(uncommitted);
  assert.deepEqual(await server.stopped, { code: 1, signal: null });
  assert.match(server.logs(), /Live round checkpoint failed/);
  await rm(roomsFile, { recursive: true });
  await rename(saved, roomsFile);
  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.deepEqual(project(alice), before, 'unacknowledged failed write did not survive the restart');
  await success(bob, 'roll-dice', { actionId: 'roll-2' });
  await resolveMovement(bob);
  await success(bob, 'end-turn', { actionId: 'end-2' });

  // Alice next lands at tile 10 (jail visit), Bob pays rent already, and
  // Alice's following roll reaches the unowned airport at tile 15.
  await success(alice, 'roll-dice', { actionId: 'roll-3' });
  await resolveMovement(alice);
  await success(alice, 'end-turn', { actionId: 'end-3' });
  await success(bob, 'roll-dice', { actionId: 'roll-4' });
  await resolveMovement(bob);
  await success(bob, 'end-turn', { actionId: 'end-4' });
  await success(alice, 'roll-dice', { actionId: 'roll-5' });
  await resolveMovement(alice);
  await success(alice, 'decline-property', { tileIndex: 15, actionId: 'auction-open' });
  await waitFor(bob, snapshot => snapshot?.game?.auction?.active);
  const auctionOpeningCash = project(bob).seats.map(seat => seat[1]);
  await success(bob, 'auction-bid', { amount: 10, actionId: 'auction-bid-open' });
  const opened = await waitFor(alice, snapshot => snapshot?.game?.auction?.highestBid === 10);
  await sleep(Math.max(0, opened.game.auction.cooldownUntil - Date.now()) + 25);
  await success(alice, 'auction-bid', { amount: 30, actionId: 'auction-bid-raise' });
  const raised = await waitFor(bob, snapshot => snapshot?.game?.auction?.highestBid === 30);
  assert.equal(raised.game.auction.highestBidderId, alicePlayer);
  await sleep(Math.max(0, raised.game.auction.cooldownUntil - Date.now()) + 25);
  const finalBid = { amount: 50, actionId: 'auction-bid' };
  await success(bob, 'auction-bid', finalBid);
  const auction = bob.snapshot.game.auction;
  const beforeAuction = project(bob);
  assert.deepEqual(beforeAuction.seats.map(seat => seat[1]), auctionOpeningCash, 'bids reserve rather than immediately charge cash');
  assert.notEqual(auction.highestBidderId, alicePlayer);
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server));
  assert.equal(bob.snapshot.game.auction.tileIndex, 15);
  assert.equal(bob.snapshot.game.auction.highestBid, finalBid.amount);
  assert.equal(bob.snapshot.game.auction.highestBidderId, auction.highestBidderId);
  assert.ok(bob.snapshot.game.auction.endsAt > Date.now(), 'resumed auction gets a live bidding window');
  assert.deepEqual(project(bob), beforeAuction);
  await success(bob, 'auction-bid', finalBid);
  await waitFor(bob, snapshot => snapshot?.game?.auction == null);
  assert.equal(project(bob).ownership[15][1], auction.highestBidderId, 're-armed timer settles once with actual tile ownership');
  assert.equal(project(bob).seats.find(seat => seat[0] === auction.highestBidderId)[1], beforeAuction.seats.find(seat => seat[0] === auction.highestBidderId)[1] - finalBid.amount);
  assert.equal(project(alice).seats.find(seat => seat[0] === alicePlayer)[1], beforeAuction.seats.find(seat => seat[0] === alicePlayer)[1]);
  await stop(server);
  console.log('live round recovery: two clients, SIGKILL, acknowledged IDs, failed write and resumed auction verified');

  // A second disposable table rolls deterministic 2 + 2 to Earnings Tax.
  // Both clients must see the same partial payment and the same settled claim.
  server = await boot([2, 2]);
  alice = await connect(server);
  bob = await connect(server);
  const debtRoom = await success(alice, 'create-room', {
    clientId: 'debt_alice', nickname: 'Alice', visibility: 'private', roomCode: 'DEBT01'
  });
  await success(bob, 'join-room', { clientId: 'debt_bob', nickname: 'Bob', roomCode: debtRoom.roomCode });
  await success(alice, 'set-setting', { key: 'startingCash', value: 100 });
  await success(alice, 'set-setting', { key: 'bankLoans', value: true });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'start-debt' });
  const expectedPayer = alice.snapshot.game.currentPlayerId;
  assert.equal(alice.snapshot.game.players.find(seat => seat.id === expectedPayer).cash, 100);
  await success(alice, 'roll-dice', { actionId: 'roll-tax' });
  await resolveMovement(alice);
  for (const seat of [alice, bob]) {
    const { game } = await waitFor(seat, snapshot => snapshot?.game?.pendingPayment?.amountRemaining === 100);
    assert.equal(game.pendingPayment.playerId, expectedPayer);
    assert.equal(game.players.find(player => player.id === expectedPayer).cash, 0);
  }
  const loanRequest = { actionId: 'rescue-loan', requestId: 'rescue-loan' };
  await success(alice, 'take-bank-loan', loanRequest);
  for (const seat of [alice, bob]) {
    const { game } = await waitFor(seat, snapshot => snapshot?.game?.pendingPayment == null);
    assert.equal(game.players.find(player => player.id === expectedPayer).cash, 200);
  }
  await success(alice, 'take-bank-loan', loanRequest);
  assert.equal(alice.snapshot.game.players.find(player => player.id === expectedPayer).cash, 200);
  const repaymentRequest = { amount: 75, actionId: 'repay-rescue', requestId: 'repay-rescue' };
  const repaid = await success(alice, 'repay-bank-loan', repaymentRequest);
  assert.equal(repaid.loan.remaining, 375);
  const repaidTable = project(alice);
  assert.equal(repaidTable.seats.find(seat => seat[0] === expectedPayer)[1], 125);
  await stop(server);
  server = await boot();
  ({ alice, bob } = await restorePair(server, 'debt_alice', 'debt_bob'));
  assert.deepEqual(project(alice), repaidTable);
  assert.deepEqual(project(bob), repaidTable);
  assert.deepEqual(await success(alice, 'repay-bank-loan', repaymentRequest), repaid);
  assert.deepEqual(await success(alice, 'repay-bank-loan', { ...repaymentRequest, actionId: 'retry-repay-rescue' }), repaid);
  assert.equal(alice.snapshot.game.players.find(player => player.id === expectedPayer).bankLoan.remaining, 375);
  assert.deepEqual(project(alice), repaidTable);
  await stop(server);
  console.log('live debt: partial tax, emergency funding, and one repayment across both restart replay keys');

  // An accepted market order must survive restart with its original receipt and
  // personal ledger. A retry exercises both the action and economy replay keys.
  server = await boot();
  alice = await connect(server);
  bob = await connect(server);
  const traderId = 'market_alice';
  const viewerId = 'market_bob';
  const marketRoom = await success(alice, 'create-room', {
    clientId: traderId, nickname: 'Alice', visibility: 'private', roomCode: 'MARKET'
  });
  await success(bob, 'join-room', { clientId: viewerId, nickname: 'Bob', roomCode: marketRoom.roomCode });
  await success(alice, 'set-setting', { key: 'market', value: true });
  await success(alice, 'set-setting', { key: 'marketComplexity', value: 'shorting' });
  await success(alice, 'set-setting', { key: 'auction', value: false });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'start-market' });
  const marketOrder = { instrumentId: 'brazil', side: 'buy', quantity: 1, actionId: 'buy-one-index', requestId: 'buy-one-index' };
  const traded = await success(alice, 'market-order', marketOrder);
  assert.equal(traded.order.total, 102);
  assert.equal(traded.economy.market.positions.brazil.quantity, 1);
  assert.equal(traded.economy.market.personalTrades.length, 1);
  const tradedTable = project(alice);
  const tradedPlayerId = alice.snapshot.game.currentPlayerId;
  assert.equal(tradedTable.seats.find(seat => seat[0] === tradedPlayerId)[1], 1398);
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server, traderId, viewerId));
  assert.deepEqual(project(alice), tradedTable);
  assert.deepEqual(project(bob), tradedTable);
  assert.deepEqual(await success(alice, 'market-order', marketOrder), traded);
  const sameRequest = await success(alice, 'market-order', { ...marketOrder, actionId: 'retry-buy-one-index' });
  assert.deepEqual(sameRequest.order, traded.order);
  const restoredMarket = (await success(alice, 'get-economy-snapshot')).economy.market;
  assert.equal(restoredMarket.positions.brazil.quantity, 1);
  assert.deepEqual(restoredMarket.personalTrades, traded.economy.market.personalTrades);
  const otherMarket = (await success(bob, 'get-economy-snapshot')).economy.market;
  assert.deepEqual(otherMarket.positions, {});
  assert.deepEqual(otherMarket.personalTrades, []);
  assert.deepEqual(project(alice), tradedTable);
  console.log('live economy: two clients saw one market charge across restart, both replay keys and a private receipt');

  // Use ordinary turns to hold one short and one margin long concurrently, then
  // make sure the server rehydrates both policies and their reserved cash.
  await success(alice, 'roll-dice', { actionId: 'market-alice-roll' });
  await resolveMovement(alice);
  await success(alice, 'decline-property', { actionId: 'market-alice-pass', tileIndex: 5 });
  await success(alice, 'end-turn', { actionId: 'market-alice-end' });
  const shortOrder = { instrumentId: 'brazil', quantity: 1, actionId: 'open-one-short', requestId: 'open-one-short' };
  const short = await success(bob, 'open-short', shortOrder);
  assert.equal(short.economy.market.shorts.positions.brazil.quantity, 1);
  assert.equal(short.economy.market.shorts.reservedCash, 50);
  assert.equal(short.economy.market.shorts.borrowable.brazil, 49);
  await success(bob, 'roll-dice', { actionId: 'market-bob-roll' });
  await resolveMovement(bob);
  await success(bob, 'decline-property', { actionId: 'market-bob-pass', tileIndex: 5 });
  await success(bob, 'end-turn', { actionId: 'market-bob-end' });
  const marginOrder = { instrumentId: 'brazil', quantity: 2, actionId: 'open-two-margin', requestId: 'open-two-margin' };
  const margin = await success(alice, 'open-margin', marginOrder);
  assert.equal(margin.economy.market.margin.positions.brazil.quantity, 2);
  assert.equal(margin.economy.market.margin.balance, 2 * margin.economy.market.quotes.brazil);
  assert.equal(margin.economy.market.margin.collateral, Math.ceil(margin.economy.market.margin.balance / 4));
  const expandedTable = project(alice);
  const expandedMarkets = await Promise.all([alice, bob].map(async seat => (await success(seat, 'get-economy-snapshot')).economy.market));
  assert.deepEqual(expandedMarkets[0].shorts.positions, {});
  assert.deepEqual(expandedMarkets[1].margin.positions, {});
  await stop(server);
  server = await boot();
  ({ alice, bob } = await restorePair(server, traderId, viewerId));
  assert.deepEqual(project(alice), expandedTable);
  assert.deepEqual(project(bob), expandedTable);
  assert.deepEqual(await success(bob, 'open-short', shortOrder), short);
  assert.deepEqual(await success(alice, 'open-margin', marginOrder), margin);
  assert.deepEqual(await success(alice, 'open-margin', { ...marginOrder, actionId: 'retry-open-two-margin' }), margin);
  const rehydratedMarkets = await Promise.all([alice, bob].map(async seat => (await success(seat, 'get-economy-snapshot')).economy.market));
  assert.deepEqual(rehydratedMarkets, expandedMarkets);
  assert.deepEqual(project(alice), expandedTable);
  await stop(server);
  console.log('live advanced market: margin, short, reserves and viewer privacy survived restart and retries');

  // Ordinary five rounds, not accelerated clocks or injected deeds: borrow
  // against Rio, let the cure round pass, then restore the foreclosure.
  server = await boot([1, 2]);
  alice = await connect(server);
  bob = await connect(server);
  const debtorClientId = 'secured_alice';
  const witnessClientId = 'secured_bob';
  const securedRoom = await success(alice, 'create-room', {
    clientId: debtorClientId, nickname: 'Alice', visibility: 'private', roomCode: 'PLEDGE'
  });
  await success(bob, 'join-room', { clientId: witnessClientId, nickname: 'Bob', roomCode: securedRoom.roomCode });
  await success(alice, 'set-setting', { key: 'startingCash', value: 100 });
  await success(alice, 'set-setting', { key: 'bankLoans', value: true });
  await success(alice, 'set-setting', { key: 'auction', value: false });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'secured-start' });
  const debtorId = alice.snapshot.game.currentPlayerId;
  const witnessId = alice.snapshot.game.players.find(player => player.id !== debtorId).id;
  async function securedRoll(session, playerId, index, label) {
    const previous = session.snapshot.game.diceRollSequence;
    await success(session, 'roll-dice', { actionId: label + '-roll' });
    await waitFor(session, snapshot => snapshot?.game?.diceRollSequence > previous
      && snapshot.game.players.find(player => player.id === playerId)?.position === index);
    await resolveMovement(session);
  }
  await securedRoll(alice, debtorId, 3, 'secured-initial');
  await success(alice, 'purchase-property', { actionId: 'secured-buy', tileIndex: 3 });
  const borrowed = await success(alice, 'take-bank-loan', { actionId: 'secured-borrow', requestId: 'secured-borrow' });
  assert.equal(borrowed.loan.totalDue, 450);
  assert.deepEqual(borrowed.loan.collateralCreditQuotes, [{ tileIndex: 3, name: 'Rio', value: 60 }]);
  await success(alice, 'end-turn', { actionId: 'secured-initial-end' });
  await securedRoll(bob, witnessId, 3, 'secured-guest-initial');
  await success(bob, 'end-turn', { actionId: 'secured-guest-initial-end' });
  for (const index of [6, 9, 12, 15]) {
    for (const [seat, playerId, label] of [[alice, debtorId, 'alice'], [bob, witnessId, 'bob']]) {
      const prefix = 'secured-' + label + '-' + index;
      await securedRoll(seat, playerId, index, prefix);
      await success(seat, 'decline-property', { actionId: prefix + '-pass', tileIndex: index });
      await success(seat, 'end-turn', { actionId: prefix + '-end' });
    }
  }
  const ownLoan = session => session.snapshot.game.players.find(player => player.id === debtorId).bankLoan;
  await waitFor(alice, snapshot => snapshot?.game?.pendingPayment?.playerId === debtorId);
  assert.equal(alice.snapshot.game.roundNumber, 6);
  assert.equal(ownLoan(alice).status, 'defaulted');
  assert.equal(ownLoan(alice).collateralCreditApplied, 60);
  assert.deepEqual(ownLoan(alice).collateralSeizedTileIndices, [3]);
  const remaining = ownLoan(alice).remaining;
  assert.ok(remaining > 0 && remaining < 390);
  assert.equal(ownLoan(alice).residualDebt, remaining);
  assert.equal(alice.snapshot.game.pendingPayment.amountRemaining, remaining);
  const foreclosedTable = project(alice);
  assert.equal(foreclosedTable.ownership[3][1], null);
  assert.equal(foreclosedTable.seats.find(seat => seat[0] === debtorId)[1], 0);
  assert.deepEqual(ownLoan(bob), { status: 'defaulted' });
  const foreclosedLoan = structuredClone(ownLoan(alice));
  await stop(server);
  server = await boot([1, 2]);
  ({ alice, bob } = await restorePair(server, debtorClientId, witnessClientId));
  assert.deepEqual(project(alice), foreclosedTable);
  assert.deepEqual(project(bob), foreclosedTable);
  assert.deepEqual(ownLoan(alice), foreclosedLoan);
  assert.deepEqual(ownLoan(bob), { status: 'defaulted' });
  assert.equal(alice.snapshot.game.pendingPayment.amountRemaining, remaining);
  console.log('live foreclosure: normal cure expiry seized one $60 deed, restored the residual debt and protected the private loan');

  // A normal debt-rescue trade can still be offered. If the restored debtor
  // retires instead of accepting, the proposed transfer must not survive.
  const rescue = await success(bob, 'propose-trade', {
    toPlayerId: debtorId, giveCash: 20, requestId: 'secured-rescue', actionId: 'secured-rescue'
  });
  assert.equal(rescue.trade.giveCash, 20);
  await waitFor(alice, snapshot => snapshot?.game?.pendingTrade?.id === rescue.trade.id);
  const witnessCash = foreclosedTable.seats.find(seat => seat[0] === witnessId)[1];
  await success(alice, 'declare-bankruptcy', { actionId: 'secured-retire' });
  for (const seat of [alice, bob]) {
    const { game } = await waitFor(seat, snapshot => snapshot?.game?.lastWinner?.id === witnessId && !snapshot.game.started);
    assert.equal(game.pendingTrade, null);
    assert.equal(game.pendingPayment, null);
    assert.equal(game.players.find(player => player.id === debtorId).bankrupt, true);
    assert.equal(game.players.find(player => player.id === witnessId).cash, witnessCash);
    assert.ok(game.feed.some(entry => entry.text.includes('A pending trade was cancelled.')));
  }
  await stop(server);
  console.log('live default exit: retirement after foreclosure recovery cancelled the pending trade and left both clients consistent');

  // Retire while two other human seats remain. The live checkpoint must
  // contain the already-distributed estate and not need the retiree to resume.
  server = await boot();
  alice = await connect(server);
  bob = await connect(server);
  let charlie = await connect(server);
  const clients = { Alice: 'estate_alice', Bob: 'estate_bob', Charlie: 'estate_charlie' };
  const estateRoom = await success(alice, 'create-room', {
    clientId: clients.Alice, nickname: 'Alice', visibility: 'private', roomCode: 'ESTATE'
  });
  await success(bob, 'join-room', { clientId: clients.Bob, nickname: 'Bob', roomCode: estateRoom.roomCode });
  await success(charlie, 'join-room', { clientId: clients.Charlie, nickname: 'Charlie', roomCode: estateRoom.roomCode });
  await success(alice, 'set-setting', { key: 'market', value: true });
  await success(bob, 'set-ready', { ready: true });
  await success(charlie, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'estate-start' });
  const retireeId = alice.snapshot.game.currentPlayerId;
  const estateOrder = await success(alice, 'market-order', {
    instrumentId: 'brazil', side: 'buy', quantity: 1, requestId: 'estate-buy-index', actionId: 'estate-buy-index'
  });
  assert.equal(estateOrder.order.total, 102);
  await success(alice, 'roll-dice', { actionId: 'estate-roll' });
  await resolveMovement(alice);
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'estate-buy-airport' });
  await success(alice, 'manage-property', { tileIndex: 5, action: 'mortgage', actionId: 'estate-mortgage' });
  assert.equal(alice.snapshot.game.tiles[5].mortgaged, true);
  assert.equal(alice.snapshot.game.tiles[5].ownerId, retireeId);
  const exitAction = { actionId: 'estate-retire' };
  const retired = await success(alice, 'declare-bankruptcy', exitAction);
  const assertEstate = snapshot => {
    const { game } = snapshot;
    assert.equal(game.started, true);
    assert.notEqual(game.currentPlayerId, retireeId);
    assert.equal(game.pendingPayment, null);
    assert.equal(game.tiles[5].ownerId, null);
    assert.equal(game.tiles[5].mortgaged, false);
    const retiree = game.players.find(player => player.id === retireeId);
    assert.deepEqual({ bankrupt: retiree.bankrupt, cash: retiree.cash, properties: retiree.properties },
      { bankrupt: true, cash: 0, properties: [] });
    assert.equal(game.feed.filter(entry => entry.text === "Alice's market positions were liquidated for $98.").length, 1);
    assert.equal(game.feed.filter(entry => entry.text === 'Alice forfeits $1396 to the bank.').length, 1);
    assert.equal(game.feed.filter(entry => entry.text === 'Alice is bankrupt and removed from the game.').length, 1);
  };
  for (const seat of [bob, charlie]) {
    const snapshot = await waitFor(seat, update => update?.game?.players.some(player => player.id === retireeId && player.bankrupt));
    assertEstate(snapshot);
  }
  const estateTable = project(bob);
  await stop(server);

  server = await boot();
  bob = await connect(server);
  charlie = await connect(server);
  for (const [seat, clientId] of [[bob, clients.Bob], [charlie, clients.Charlie]]) {
    await success(seat, 'restore-session', { clientId });
  }
  for (const seat of [bob, charlie]) {
    assertEstate(await waitFor(seat, update => update?.game?.started && !update.room.recoveringUntil));
    assert.deepEqual(project(seat), estateTable);
  }
  alice = await connect(server);
  await success(alice, 'restore-session', { clientId: clients.Alice });
  assert.deepEqual(await success(alice, 'declare-bankruptcy', exitAction), retired, 'a retried exit returns the committed result');
  for (const seat of [alice, bob, charlie]) assertEstate(seat.snapshot);
  const nextNickname = bob.snapshot.game.players.find(player => player.id === estateTable.currentPlayerId).nickname;
  const nextSeat = nextNickname === 'Bob' ? bob : charlie;
  await success(nextSeat, 'roll-dice', { actionId: 'estate-next-roll' });
  await resolveMovement(nextSeat);
  assert.equal(nextSeat.snapshot.game.pendingPurchaseOffer.tileIndex, 5);
  await success(nextSeat, 'purchase-property', { tileIndex: 5, actionId: 'estate-rebuy' });
  assert.equal(nextSeat.snapshot.game.tiles[5].ownerId, estateTable.currentPlayerId);
  await stop(server);
  console.log('live estate: retirement liquidated holdings and released a mortgage, survived hard restart once, and let the next seat buy the deed');

  // Negotiate and restore a normal two-seat loan. Only the negotiated
  // recipient can accept; both transport and contract memo keys survive.
  server = await boot();
  alice = await connect(server);
  bob = await connect(server);
  const lenderClientId = 'contract_alice';
  const borrowerClientId = 'contract_bob';
  const contractRoom = await success(alice, 'create-room', {
    clientId: lenderClientId, nickname: 'Alice', visibility: 'private', roomCode: 'NOTES1'
  });
  await success(bob, 'join-room', { clientId: borrowerClientId, nickname: 'Bob', roomCode: contractRoom.roomCode });
  await success(alice, 'set-setting', { key: 'playerFinance', value: true });
  await success(alice, 'set-setting', { key: 'auction', value: false });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'notes-start' });
  const lenderId = alice.snapshot.game.currentPlayerId;
  const borrowerId = alice.snapshot.game.players.find(player => player.id !== lenderId).id;
  const openedNote = await success(alice, 'propose-player-contract', {
    kind: 'loan', toPlayerId: borrowerId, amount: 120, durationRounds: 3, premiumRate: 25,
    requestId: 'notes-draft', actionId: 'notes-draft'
  });
  const counteredNote = await success(bob, 'counter-player-contract', {
    contractId: openedNote.contract.id, amount: 100, requestId: 'notes-counter', actionId: 'notes-counter'
  });
  assert.equal(counteredNote.countered, true);
  assert.notEqual(counteredNote.contract.id, openedNote.contract.id);
  assert.equal(counteredNote.contract.lastProposerId, borrowerId);
  assert.equal(counteredNote.contract.totalDue, 125);
  const noteId = counteredNote.contract.id;
  const withCash = session => project(session).seats.map(seat => seat[1]);
  const noteFor = session => session.snapshot.game.playerContracts.active.find(contract => contract.id === noteId);
  const acceptNote = { accept: true, contractId: noteId, actionId: 'notes-accept', requestId: 'notes-accept' };
  const repayNote = { contractId: noteId, amount: 25, actionId: 'notes-repay', requestId: 'notes-repay' };
  assert.deepEqual(withCash(alice), [1500, 1500], 'negotiation does not disburse cash');
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server, lenderClientId, borrowerClientId));
  for (const seat of [alice, bob]) {
    const { pending } = seat.snapshot.game.playerContracts;
    assert.equal(pending.id, noteId);
    assert.equal(pending.lastProposerId, borrowerId);
    assert.equal(pending.totalDue, 125);
    assert.deepEqual(withCash(seat), [1500, 1500]);
  }
  assert.equal((await request(bob, 'respond-player-contract', { ...acceptNote, actionId: 'notes-wrong-seat' })).success, false);
  const acceptedNote = await success(alice, 'respond-player-contract', acceptNote);
  assert.equal(acceptedNote.accepted, true);
  assert.equal(acceptedNote.contract.remaining, 125);
  const partPaid = await success(bob, 'repay-player-contract', repayNote);
  assert.equal(partPaid.contract.remaining, 100);
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server, lenderClientId, borrowerClientId));
  for (const [seat, event, sent, previous] of [
    [alice, 'respond-player-contract', acceptNote, acceptedNote],
    [bob, 'repay-player-contract', repayNote, partPaid]
  ]) {
    assert.deepEqual(await success(seat, event, sent), previous, 'transport replay returns original acknowledgement');
    const replay = await success(seat, event, { ...sent, actionId: sent.actionId + '-retry' });
    assert.equal(replay.contract.id, noteId, 'contract memo returns the same contract');
    assert.equal(replay.contract.remaining, 100);
  }
  for (const seat of [alice, bob]) {
    assert.deepEqual(withCash(seat), [1425, 1575]);
    assert.equal(noteFor(seat).remaining, 100);
    assert.equal(seat.snapshot.game.playerContracts.pending, null);
  }

  // Buy a deed during ordinary turns and originate one temporary rent share
  // on it. Terms and cash are shared by the parties; ownership is not.
  await success(alice, 'roll-dice', { actionId: 'notes-lender-roll' });
  await resolveMovement(alice);
  await success(alice, 'decline-property', { tileIndex: 5, actionId: 'notes-lender-pass' });
  await success(alice, 'end-turn', { actionId: 'notes-lender-end' });
  await success(bob, 'roll-dice', { actionId: 'notes-borrower-roll' });
  await resolveMovement(bob);
  await success(bob, 'purchase-property', { tileIndex: 5, actionId: 'notes-buy-deed' });
  await success(bob, 'end-turn', { actionId: 'notes-borrower-end' });
  const share = await success(alice, 'propose-player-contract', {
    kind: 'equity', toPlayerId: borrowerId, propertyIndex: 5, amount: 75, equityShare: 30, durationRounds: 3,
    requestId: 'notes-share', actionId: 'notes-share'
  });
  const fundedShare = await success(bob, 'respond-player-contract', {
    accept: true, contractId: share.contract.id, requestId: 'notes-share-fund', actionId: 'notes-share-fund'
  });
  assert.equal(fundedShare.contract.equityShare, 30);
  assert.equal(fundedShare.contract.expiresRound - fundedShare.contract.acceptedRound, 3);
  assert.equal(fundedShare.contract.permanent, false);
  for (const seat of [alice, bob]) {
    const { game } = await waitFor(seat, snapshot => snapshot?.game?.playerContracts.active.some(contract => contract.id === share.contract.id));
    assert.deepEqual(withCash(seat), [1350, 1450]);
    assert.equal(game.tiles[5].ownerId, borrowerId);
  }
  await stop(server);
  console.log('live contracts: both replay keys survived restart without double funding or repayment, and rent share left deed ownership intact');

  for (const [board, size, jail, code] of [
    ['standard-40', 40, 10, 'TURN40'],
    ['metro-52', 52, 13, 'TURN52']
  ]) {
    // Start from honest rolls and decline two properties to earn an extra
    // roll twice. The restarted table should remember that the next doubles
    // send the host to this board's own jail and hand the dice to the guest.
    server = await boot([3, 3, 5, 5]);
    alice = await connect(server);
    bob = await connect(server);
    const hostClientId = 'turn_host_' + size;
    const guestClientId = 'turn_guest_' + size;
    const turnsRoom = await success(alice, 'create-room', {
      clientId: hostClientId, nickname: 'Alice', visibility: 'private', roomCode: code
    });
    await success(bob, 'join-room', { clientId: guestClientId, nickname: 'Bob', roomCode: turnsRoom.roomCode });
    await success(alice, 'set-setting', { key: 'boardVariant', value: board });
    await success(alice, 'set-setting', { key: 'auction', value: false });
    await success(bob, 'set-ready', { ready: true });
    await success(alice, 'start-game', { actionId: 'turns-start' });
    const host = alice.snapshot.game.currentPlayerId;
    const guest = alice.snapshot.game.players.find(player => player.id !== host).id;
    const jailedHost = room => room.game.players.find(player => player.id === host);
    assert.equal(alice.snapshot.game.boardVariant, board);
    assert.equal(alice.snapshot.game.tiles.length, size);
    for (const index of [6, 16]) {
      await success(alice, 'roll-dice', { actionId: 'turns-double-' + index });
      await resolveMovement(alice);
      assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, index);
      await success(alice, 'decline-property', { tileIndex: index, actionId: 'turns-pass-' + index });
      assert.equal(alice.snapshot.game.currentPlayerId, host);
      assert.equal(alice.snapshot.game.extraRollPending, true);
    }
    const beforeThird = project(alice);
    await stop(server);

    server = await boot([4, 4, 2, 3, 1, 2]);
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    for (const seat of [alice, bob]) {
      assert.deepEqual(project(seat), beforeThird);
      assert.equal(seat.snapshot.game.extraRollPending, true);
    }
    assert.equal((await request(alice, 'end-turn', { actionId: 'turns-premature-end' })).error,
      'You must roll again after doubles before ending your turn.');
    const third = { actionId: 'turns-third-double' };
    const sentToJail = await success(alice, 'roll-dice', third);
    for (const seat of [alice, bob]) {
      const room = await waitFor(seat, update => update?.game?.currentPlayerId === guest);
      assert.equal(jailedHost(room).position, jail);
      assert.equal(jailedHost(room).inJail, true);
      assert.equal(room.game.extraRollPending, false);
      assert.equal(room.game.hasRolled, false);
      assert.equal(room.game.diceRollSequence, 3);
    }
    // The turn is already assigned, but the teleport still has to finish.
    await resolveMovement(alice);
    await success(bob, 'roll-dice', { actionId: 'turns-guest-roll' });
    await resolveMovement(bob);
    await success(bob, 'decline-property', { tileIndex: 5, actionId: 'turns-guest-pass' });
    await success(bob, 'end-turn', { actionId: 'turns-guest-end' });
    const fine = { actionId: 'turns-pay-fine' };
    const paid = await success(alice, 'pay-jail-fine', fine);
    const afterFine = project(alice);
    assert.equal(jailedHost(alice.snapshot).cash, 1450);
    assert.equal(jailedHost(alice.snapshot).inJail, false);
    await stop(server);

    server = await boot([1, 2]);
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    assert.deepEqual(await success(alice, 'roll-dice', third), sentToJail);
    assert.deepEqual(await success(alice, 'pay-jail-fine', fine), paid);
    for (const seat of [alice, bob]) {
      assert.deepEqual(project(seat), afterFine);
      assert.equal(jailedHost(seat.snapshot).inJail, false);
      assert.equal(jailedHost(seat.snapshot).cash, 1450);
    }
    await success(alice, 'roll-dice', { actionId: 'turns-after-jail-roll' });
    await resolveMovement(alice);
    assert.equal(jailedHost(alice.snapshot).position, jail + 3);

    // In the same recovered table, the surviving seat starts a normal rematch.
    // The board/digest and seat ids are kept, but positions/ledgers start fresh.
    const originalRuleset = alice.snapshot.game.rulesetDigest;
    const originalStartedAt = alice.snapshot.game.startedAt;
    await success(alice, 'decline-property', { tileIndex: jail + 3, actionId: 'turns-pass-after-jail' });
    await success(alice, 'declare-bankruptcy', { actionId: 'turns-retire' });
    await waitFor(bob, update => update?.game?.lastWinner?.id === guest && !update.game.started);
    await success(bob, 'start-game', { actionId: 'turns-rematch' });
    for (const seat of [alice, bob]) {
      const { game } = await waitFor(seat, update => update?.game?.started && update.game.startedAt > originalStartedAt);
      assert.equal(game.boardVariant, board);
      assert.equal(game.tiles.length, size);
      assert.equal(game.rulesetDigest, originalRuleset);
      assert.equal(game.roundNumber, 1);
      assert.equal(game.pendingPayment, null);
      assert.equal(game.lastWinner, null);
      assert.deepEqual(game.players.map(player => [player.id, player.position, player.cash, player.bankrupt, player.inJail]),
        [[host, 0, 1500, false, false], [guest, 0, 1500, false, false]]);
    }
    await stop(server);
    console.log(`live turns ${board}: restored doubles streak, prison handoff, one $50 payment, normal next roll and clean rematch`);
  }

  for (const [board, size, destination, code] of [
    ['standard-40', 40, 39, 'CARD40'],
    ['metro-52', 52, 48, 'CARD52']
  ]) {
    // Use real movement and the first remaining slot in the ordinary deck.
    // The host's card advances to the board's Marina Bay and stays depleted
    // after recovery; the next seat should see the distinct Start card.
    server = await boot([3, 4], { firstCard: true });
    alice = await connect(server);
    bob = await connect(server);
    const hostClientId = 'draw_host_' + size;
    const guestClientId = 'draw_guest_' + size;
    const cardsRoom = await success(alice, 'create-room', {
      clientId: hostClientId, nickname: 'Alice', visibility: 'private', roomCode: code
    });
    await success(bob, 'join-room', { clientId: guestClientId, nickname: 'Bob', roomCode: cardsRoom.roomCode });
    await success(alice, 'set-setting', { key: 'boardVariant', value: board });
    await success(alice, 'set-setting', { key: 'auction', value: false });
    await success(bob, 'set-ready', { ready: true });
    await success(alice, 'start-game', { actionId: 'cards-start' });
    const host = alice.snapshot.game.currentPlayerId;
    const guest = alice.snapshot.game.players.find(player => player.id !== host).id;
    const first = { actionId: 'cards-draw-first' };
    const accepted = await success(alice, 'roll-dice', first);
    assert.deepEqual(alice.cardReveals, [{ tileIndex: 7, text: 'Advance to Marina Bay', action: 'moveTo', cash: 0 }]);
    assert.deepEqual(bob.cardReveals, []);
    const movedTable = project(alice);
    assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, destination);
    assert.equal(movedTable.seats.find(row => row[0] === host)[2], destination);
    await stop(server);

    server = await boot([3, 4], { firstCard: true });
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    for (const seat of [alice, bob]) {
      assert.deepEqual(project(seat), movedTable);
      assert.equal(seat.snapshot.game.pendingPurchaseOffer.tileIndex, destination);
    }
    assert.deepEqual(await success(alice, 'roll-dice', first), accepted);
    assert.deepEqual(alice.cardReveals, [], 'replayed acknowledgement does not deal or reveal another card');
    await success(alice, 'purchase-property', { tileIndex: destination, actionId: 'cards-buy' });
    await success(alice, 'end-turn', { actionId: 'cards-host-end' });
    await success(bob, 'roll-dice', { actionId: 'cards-draw-next' });
    await resolveMovement(bob);
    assert.deepEqual(bob.cardReveals, [{
      tileIndex: 7, text: 'Advance to Start and collect $200', action: 'collectStart', cash: 200
    }]);
    assert.deepEqual(alice.cardReveals, []);
    for (const seat of [alice, bob]) {
      const current = project(seat);
      assert.equal(current.ownership[destination][1], host);
      assert.deepEqual(current.seats.find(row => row[0] === guest).slice(1, 3), [1700, 0]);
      assert.equal(current.seats.find(row => row[0] === host)[1], 1100);
    }
    await stop(server);
    console.log(`live cards ${board}: board-aware destination, private reveal, durable depletion and no duplicate reward`);
  }

  for (const [board, size, code, guestPolicy, winner] of [
    ['standard-40', 40, 'CITY40', 'low-tax', 'low-tax'],
    ['metro-52', 52, 'CITY52', 'bank-first', null]
  ]) {
    // Honest dice and a bounded random sample reach the ordinary round-four
    // City Election without staging an artificial event or injecting a vote.
    server = await boot([2, 3], { electionSample: true });
    alice = await connect(server);
    bob = await connect(server);
    const hostClientId = 'council_host_' + size;
    const guestClientId = 'council_guest_' + size;
    const cityRoom = await success(alice, 'create-room', {
      clientId: hostClientId, nickname: 'Alice', visibility: 'private', roomCode: code
    });
    await success(bob, 'join-room', { clientId: guestClientId, nickname: 'Bob', roomCode: cityRoom.roomCode });
    await success(alice, 'set-setting', { key: 'boardVariant', value: board });
    await success(alice, 'set-setting', { key: 'auction', value: false });
    await success(alice, 'set-setting', { key: 'globalEvents', value: true });
    await success(bob, 'set-ready', { ready: true });
    await success(alice, 'start-game', { actionId: 'council-start' });
    const host = alice.snapshot.game.currentPlayerId;
    const guest = alice.snapshot.game.players.find(player => player.id !== host).id;
    const eventFor = seat => seat.snapshot.game.globalEvent;
    async function playCouncilRound(destination) {
      for (const [name, seat, playerId] of [['host', alice, host], ['guest', bob, guest]]) {
        const label = `council-${name}-${destination}`;
        await success(seat, 'roll-dice', { actionId: label + '-roll' });
        await resolveMovement(seat);
        assert.equal(seat.snapshot.game.players.find(player => player.id === playerId).position, destination);
        if (seat.snapshot.game.pendingPurchaseOffer) {
          assert.equal(seat.snapshot.game.pendingPurchaseOffer.tileIndex, destination);
          await success(seat, 'decline-property', { actionId: label + '-pass', tileIndex: destination });
        }
        await success(seat, 'end-turn', { actionId: label + '-end' });
      }
    }
    for (const destination of [5, 10, 15]) await playCouncilRound(destination);
    // The guest's action ACK need not arrive after the host's current view.
    await waitFor(alice, update => update?.game?.roundNumber === 4 && update.game.globalEvent?.phase === 'voting');
    assert.equal(eventFor(alice).id, 'city-election');
    assert.equal(eventFor(alice).phase, 'voting');
    assert.deepEqual(eventFor(alice).votes, {});
    assert.equal(Object.hasOwn(eventFor(alice), 'voteNonce'), false, 'the public ballot does not expose the private nonce');
    const election = { eventId: eventFor(alice).id, voteRound: eventFor(alice).voteRound };
    const hostBallot = { ...election, choiceId: 'low-tax', actionId: 'council-host-vote', requestId: 'council-host-vote' };
    const acceptedVote = await success(alice, 'vote-global-event', hostBallot);
    const inProgress = structuredClone(eventFor(alice));
    assert.deepEqual(inProgress.votes, { [host]: 'low-tax' });
    const oneVoteText = 'Alice cast a vote in the city election.';
    await stop(server);

    server = await boot([4, 5]);
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    for (const seat of [alice, bob]) assert.deepEqual(eventFor(seat), inProgress);
    assert.deepEqual(await success(alice, 'vote-global-event', hostBallot), acceptedVote, 'transport replay is restored');
    assert.deepEqual(await success(alice, 'vote-global-event', { ...hostBallot, actionId: 'council-host-vote-retry' }),
      acceptedVote, 'the game ballot memo is also restored');
    assert.equal(alice.snapshot.game.feed.filter(entry => entry.text === oneVoteText).length, 1);
    assert.deepEqual(eventFor(alice), inProgress);

    await success(bob, 'vote-global-event', { ...election, choiceId: guestPolicy, actionId: 'council-guest-vote', requestId: 'council-guest-vote' });
    const response = await waitFor(bob, update => update?.game?.globalEvent?.phase === 'active');
    const resolved = structuredClone(response.game.globalEvent);
    assert.equal(resolved.resolvedChoice, winner);
    assert.equal(resolved.roundsRemaining, 6);
    assert.deepEqual(resolved.votes, { [host]: 'low-tax', [guest]: guestPolicy });
    const confirmation = await waitFor(alice, update => update?.game?.globalEvent?.phase === 'active');
    assert.deepEqual(confirmation.game.globalEvent, resolved);
    await stop(server);

    server = await boot([4, 5]);
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    for (const seat of [alice, bob]) assert.deepEqual(eventFor(seat), resolved);
    await playCouncilRound(24);
    for (const seat of [alice, bob]) {
      const updated = await waitFor(seat, snapshot => snapshot?.game?.roundNumber === 5);
      assert.equal(updated.game.globalEvent.resolvedChoice, winner);
      assert.equal(updated.game.globalEvent.roundsRemaining, 5);
    }
    await stop(server);
    console.log(`live election ${board}: restored one ballot, ${winner || 'no majority'}, and one normal countdown tick`);
  }

  // The actual purchase gate creates the sponsorship opportunity, with no
  // seeded balances, pending escrow, deed, or agreement. Restart on either
  // side of settlement to prove reservations and the rent ledger move once.
  for (const [board, roomCode, size] of [['standard-40', 'SPON01', 40], ['metro-52', 'SPON02', 52]]) {
    const hostClientId = 'sponsor_buyer_' + board;
    const guestClientId = 'sponsor_backer_' + board;
    server = await boot();
    alice = await connect(server);
    bob = await connect(server);
    await success(alice, 'create-room', { clientId: hostClientId, nickname: 'Alice', visibility: 'private', roomCode });
    await success(bob, 'join-room', { clientId: guestClientId, nickname: 'Bob', roomCode });
    for (const [key, value] of [['boardVariant', board], ['startingCash', 100], ['playerFinance', true], ['auction', false]]) {
      await success(alice, 'set-setting', { key, value });
    }
    await success(bob, 'set-ready', { ready: true });
    await success(alice, 'start-game', { actionId: 'sponsor-start' });
    assert.equal(alice.snapshot.game.boardVariant, board);
    assert.equal(alice.snapshot.game.tiles.length, size);
    const buyer = alice.snapshot.game.currentPlayerId;
    const backer = alice.snapshot.game.players.find(player => player.id !== buyer).id;
    const cashFor = (game, playerId) => game.players.find(player => player.id === playerId).cash;
    const expectEscrow = (seat, amount) => waitFor(seat, snapshot =>
      snapshot?.game?.pendingSponsoredPurchase?.totalContributed === amount);
    await success(alice, 'roll-dice', { actionId: 'sponsor-roll' });
    await resolveMovement(alice);
    assert.deepEqual(alice.snapshot.game.pendingPurchaseOffer, { playerId: buyer, tileIndex: 5 });

    // A one-shot gift returns the full reservation on voluntary cancellation.
    const gift = await success(alice, 'request-sponsored-purchase', { mode: 'gift', actionId: 'sponsor-gift' });
    assert.equal(gift.sponsorship.amountNeeded, 100);
    await success(bob, 'contribute-sponsored-purchase', { amount: 25, contributionId: 'gift-25', actionId: 'gift-25' });
    const { game: holdingGift } = await expectEscrow(alice, 25);
    assert.equal(cashFor(holdingGift, backer), 75);
    await success(alice, 'decline-sponsored-purchase', { actionId: 'sponsor-cancel' });
    const { game: refunded } = await waitFor(bob, snapshot => snapshot?.game?.pendingSponsoredPurchase === null);
    assert.equal(cashFor(refunded, backer), 100);
    assert.equal(refunded.pendingPurchaseOffer.tileIndex, 5);

    const deal = await success(alice, 'request-sponsored-purchase', {
      mode: 'equity', sharePct: 25, durationRounds: 4, requestId: 'share-open', actionId: 'share-open'
    });
    const first = { amount: 40, contributionId: 'share-40', requestId: 'share-open', actionId: 'share-40' };
    const acceptedFirst = await success(bob, 'contribute-sponsored-purchase', first);
    assert.equal(acceptedFirst.sponsorship.amountNeeded, 60);
    assert.equal(acceptedFirst.sponsorship.durationRounds, 4);
    await expectEscrow(alice, 40);
    await stop(server);

    server = await boot();
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    for (const seat of [alice, bob]) {
      const { game } = await expectEscrow(seat, 40);
      assert.deepEqual(game.pendingSponsoredPurchase, acceptedFirst.sponsorship);
      assert.equal(game.pendingSponsoredPurchase.id, deal.sponsorship.id);
      assert.equal(cashFor(game, buyer), 100);
      assert.equal(cashFor(game, backer), 60);
      assert.equal(game.tiles[5].ownerId, null);
    }
    assert.deepEqual(await success(bob, 'contribute-sponsored-purchase', first), acceptedFirst);
    assert.deepEqual(await success(bob, 'contribute-sponsored-purchase', { ...first, actionId: 'share-40-retry' }), acceptedFirst);
    const topUp = await success(bob, 'contribute-sponsored-purchase', {
      amount: 60, contributionId: 'share-60', requestId: 'share-open', actionId: 'share-60'
    });
    assert.equal(topUp.sponsorship.amountNeeded, 0);
    assert.deepEqual(topUp.sponsorship.contributions.map(({ sponsorId, amount }) => [sponsorId, amount]), [[backer, 100]]);
    const accept = { requestId: 'share-accepted', actionId: 'share-accepted' };
    const bought = await success(alice, 'accept-sponsored-purchase', accept);
    assert.equal(bought.purchased, true);
    assert.equal(bought.contributionTotal, 100);
    await stop(server);

    server = await boot();
    ({ alice, bob } = await restorePair(server, hostClientId, guestClientId));
    assert.deepEqual(await success(alice, 'accept-sponsored-purchase', accept), bought);
    assert.deepEqual(await success(alice, 'accept-sponsored-purchase', { ...accept, actionId: 'share-accepted-retry' }), bought);
    for (const seat of [alice, bob]) {
      const { game } = seat.snapshot;
      assert.equal(game.pendingSponsoredPurchase, null);
      assert.equal(game.pendingPurchaseOffer, null);
      assert.equal(cashFor(game, buyer), 0);
      assert.equal(cashFor(game, backer), 0);
      assert.equal(game.tiles[5].ownerId, buyer);
      assert.equal(game.tiles[5].equityShares.length, 1);
      const [share] = game.tiles[5].equityShares;
      assert.equal(share.holderId, backer);
      assert.equal(share.share, 25);
      assert.equal(share.control, 'passive');
      assert.equal(share.expiresRound, game.roundNumber + 4);
      assert.equal(game.playerContracts.active.length, 1);
      const [active] = game.playerContracts.active;
      assert.equal(active.amount, 100);
      assert.equal(active.fromPlayerId, backer);
      assert.equal(active.toPlayerId, buyer);
      assert.equal(active.permanent, false);
    }
    assert.deepEqual(await request(alice, 'end-turn', { actionId: 'sponsor-end' }), {
      success: false, error: 'Raise cash or declare bankruptcy before ending the turn.'
    }, 'settlement leaves the normal zero-cash turn guard in effect');
    await stop(server);
    console.log(`live sponsorship ${board}: refunded a gift, restored and topped up one escrow, and booked one passive four-round share`);
  }

  // The host buys an airport, then lands short on Kyoto after the house bot
  // passes Jail. Only ordinary room actions and deterministic dice are used.
  server = await boot([2, 3, 4, 6, 5, 6]);
  alice = await connect(server);
  const sponsoredHost = 'recovery_house_gift';
  await success(alice, 'create-room', {
    clientId: sponsoredHost, nickname: 'Alice', visibility: 'private', roomCode: 'GIFT01'
  });
  for (const [key, value] of [
    ['boardVariant', 'standard-40'], ['bots', 1], ['botBrain', 'no-ai'], ['botDifficulty', 'house'],
    ['startingCash', 300], ['playerFinance', true], ['auction', false], ['globalEvents', false]
  ]) await success(alice, 'set-setting', { key, value });
  await success(alice, 'start-game', { actionId: 'gift-bot-start' });
  const start = alice.snapshot.game;
  const giftBuyer = start.currentPlayerId;
  const giftBot = start.players.find(player => player.isBot).id;
  assert.notEqual(giftBuyer, giftBot);
  const seatCash = (game, playerId) => game.players.find(player => player.id === playerId).cash;
  await success(alice, 'roll-dice', { actionId: 'gift-bot-first-roll' });
  await resolveMovement(alice);
  assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, 5);
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'gift-bot-first-deed' });
  await success(alice, 'end-turn', { actionId: 'gift-bot-handoff' });
  await waitFor(alice, snapshot => snapshot?.game?.currentPlayerId === giftBuyer && snapshot.game.roundNumber === 2, 20_000);
  assert.equal(alice.snapshot.game.players.find(player => player.id === giftBot).position, 10);
  assert.equal(seatCash(alice.snapshot.game, giftBot), 300);
  await success(alice, 'roll-dice', { actionId: 'gift-bot-second-roll' });
  await resolveMovement(alice);
  assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, 16);
  const requestedGift = await success(alice, 'request-sponsored-purchase', {
    mode: 'gift', actionId: 'gift-bot-request'
  });
  assert.equal(requestedGift.sponsorship.amountNeeded, 80);
  const fundedGift = await waitFor(alice, snapshot => snapshot?.game?.pendingSponsoredPurchase?.amountNeeded === 0);
  const fundedEscrow = fundedGift.game.pendingSponsoredPurchase;
  assert.deepEqual(fundedEscrow.contributions.map(({ sponsorId, amount }) => [sponsorId, amount]), [[giftBot, 80]]);
  assert.equal(seatCash(fundedGift.game, giftBot), 220, 'the bot retains its reserve and funds only the shortfall');
  await stop(server);

  server = await boot();
  alice = await connect(server);
  await success(alice, 'restore-session', { clientId: sponsoredHost });
  const restoredGift = await waitFor(alice, snapshot => snapshot?.game?.started && !snapshot.room.recoveringUntil);
  assert.deepEqual(restoredGift.game.pendingSponsoredPurchase, fundedEscrow);
  assert.equal(seatCash(restoredGift.game, giftBot), 220);
  const acceptGift = { requestId: 'gift-bot-settle', actionId: 'gift-bot-settle' };
  const settledGift = await success(alice, 'accept-sponsored-purchase', acceptGift);
  assert.equal(settledGift.contributionTotal, 80);
  assert.deepEqual(await success(alice, 'accept-sponsored-purchase', acceptGift), settledGift);
  const { game: boughtGift } = await waitFor(alice, snapshot => snapshot?.game?.tiles[16]?.ownerId === giftBuyer);
  assert.equal(boughtGift.pendingSponsoredPurchase, null);
  assert.equal(boughtGift.playerContracts.active.length, 0, 'a gift does not create a contract');
  assert.equal(seatCash(boughtGift, giftBuyer), 0);
  assert.equal(seatCash(boughtGift, giftBot), 220);
  await success(alice, 'manage-property', { tileIndex: 5, action: 'mortgage', actionId: 'gift-bot-raise-cash' });
  await success(alice, 'end-turn', { actionId: 'gift-bot-continue' });
  await stop(server);
  console.log('live house-bot sponsorship: funded only an $80 shortfall, restored one gift, bought Kyoto once and continued');

  // The host buys ACC Airport; the guest buys a passive share, then pays
  // normal airport rent after reconnecting. The guest is the shareholder
  // too, so the exact $10 from the $25 charge comes back to that same seat.
  server = await boot();
  alice = await connect(server);
  bob = await connect(server);
  const airportOwnerClientId = 'airport_share_buyer';
  const airportHolderClientId = 'airport_share_holder';
  const sharedAirportRoom = await success(alice, 'create-room', {
    clientId: airportOwnerClientId, nickname: 'Alice', visibility: 'private', roomCode: 'RENT05'
  });
  await success(bob, 'join-room', { clientId: airportHolderClientId, nickname: 'Bob', roomCode: sharedAirportRoom.roomCode });
  await success(alice, 'set-setting', { key: 'playerFinance', value: true });
  await success(alice, 'set-setting', { key: 'auction', value: false });
  await success(bob, 'set-ready', { ready: true });
  await success(alice, 'start-game', { actionId: 'live-airport-share-start' });
  const airportOwner = alice.snapshot.game.currentPlayerId;
  const airportHolder = alice.snapshot.game.players.find(player => player.id !== airportOwner).id;
  await success(alice, 'roll-dice', { actionId: 'airport-owner-roll' });
  await resolveMovement(alice);
  assert.equal(alice.snapshot.game.pendingPurchaseOffer.tileIndex, 5);
  await success(alice, 'purchase-property', { tileIndex: 5, actionId: 'airport-owner-buy' });
  const airportOffer = await success(bob, 'propose-player-contract', {
    kind: 'equity', toPlayerId: airportOwner, propertyIndex: 5, amount: 100, equityShare: 40, durationRounds: 4,
    actionId: 'airport-share-propose', requestId: 'airport-share-propose'
  });
  const airportDeal = await success(alice, 'respond-player-contract', {
    accept: true, contractId: airportOffer.contract.id, actionId: 'airport-share-fund', requestId: 'airport-share-fund'
  });
  const shareId = airportDeal.contract.id;
  assert.equal(airportDeal.contract.equityShare, 40);
  await success(alice, 'end-turn', { actionId: 'airport-owner-end' });
  await waitFor(bob, snapshot => snapshot?.game?.currentPlayerId === airportHolder);
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server, airportOwnerClientId, airportHolderClientId));
  const airportRentFeed = 'Bob paid $25 rent to Alice.';
  const findAirportShare = game => game.playerContracts.active.find(contract => contract.id === shareId);
  const airportCash = game => game.players.map(player => [player.id, player.cash]);
  const airportArrival = { actionId: 'airport-holder-roll' };
  const rentResult = await success(bob, 'roll-dice', airportArrival);
  assert.equal(rentResult.success, true);
  await resolveMovement(bob);
  for (const seat of [alice, bob]) {
    const { game } = await waitFor(seat, snapshot => snapshot?.game?.feed.some(entry => entry.text === airportRentFeed));
    assert.deepEqual(airportCash(game), [[airportOwner, 1415], [airportHolder, 1385]]);
    assert.equal(game.tiles[5].ownerId, airportOwner);
    assert.equal(game.tiles[5].currentRent, 25);
    assert.equal(findAirportShare(game).rentCollected, 10);
  }
  await stop(server);

  server = await boot();
  ({ alice, bob } = await restorePair(server, airportOwnerClientId, airportHolderClientId));
  assert.deepEqual(await success(bob, 'roll-dice', airportArrival), rentResult);
  for (const seat of [alice, bob]) {
    const { game } = seat.snapshot;
    assert.deepEqual(airportCash(game), [[airportOwner, 1415], [airportHolder, 1385]]);
    assert.equal(game.feed.filter(entry => entry.text === airportRentFeed).length, 1);
    assert.equal(game.tiles[5].ownerId, airportOwner);
    assert.equal(findAirportShare(game).rentCollected, 10);
  }
  await success(bob, 'end-turn', { actionId: 'airport-holder-end' });
  await stop(server);
  console.log('live rent share: one $25 airport payment, one $10 passive payout, ownership and replay preserved through restart');
} finally {
  for (const session of sockets) session.close();
  for (const child of reap) child.kill('SIGKILL');
  await rm(work, { recursive: true, force: true });
}
