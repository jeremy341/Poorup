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
  const deadline = Date.now() + 30_000;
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

const request = (session, name, payload = {}) => session.client.timeout(30_000).emitWithAck(name, payload);

async function success(session, name, payload) {
  const result = await request(session, name, payload);
  assert.equal(result?.success, true, `${name}: ${JSON.stringify(result)}`);
  return result;
}

async function waitFor(session, check, max = 30_000) {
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

  await stop(server);
  console.log('live contracts: both replay keys survived restart without double funding or repayment');

  // The actual purchase gate creates the sponsorship opportunity, with no
  // seeded balances, pending escrow, deed, or agreement. Restart on either
  // side of settlement to prove reservations and the rent ledger move once.
  for (const [board, roomCode, size] of [['standard-40', 'SPON01', 40]]) {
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

} finally {
  for (const session of sockets) session.close();
  for (const child of reap) child.kill('SIGKILL');
  await rm(work, { recursive: true, force: true });
}
