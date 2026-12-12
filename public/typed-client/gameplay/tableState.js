// Generated from client-v2/src/gameplay; do not edit.
const isFields = (value) => value !== null && typeof value === 'object';
const asFields = (value) => isFields(value) ? value : null;
const numberOrZero = (value) => Number(value) || 0;
const finiteOrNull = (value) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const isHexColor = (value) => /^#[0-9a-f]{6}$/i.test(String(value));
const hexColor = (value, fallback) => isHexColor(value) ? String(value).toLowerCase() : fallback;
export function sanitizeAvatarGrid(grid) {
    if (!Array.isArray(grid))
        return null;
    const clean = grid.map((row) => Array.isArray(row)
        ? row.map((cell) => typeof cell === 'string' && isHexColor(cell) ? cell.toLowerCase() : null)
        : null);
    return clean.every((row) => row !== null) ? clean : null;
}
function seatId(seat, viewer) {
    return seat.clientId === viewer ? 'p1' : seat.id;
}
function seatIdentity(seat, viewer, core) {
    return {
        id: core?.clientViewId ?? seatId(seat, viewer),
        serverId: seat.id,
        clientId: seat.clientId,
        accountId: seat.accountId || null,
        accountLinked: seat.accountLinked === true,
        roomPlayerId: seat.roomPlayerId || seat.id,
        name: String(seat.nickname || 'PLAYER').toUpperCase(),
        color: hexColor(seat.color, '#cfa75f'),
        textColor: hexColor(seat.textColor ?? seat.color, '#e8d3ab'),
    };
}
function seatPresence(seat) {
    const presence = asFields(seat.presence);
    return seat.isBot ? null : {
        state: presence?.state === 'inactive' ? 'inactive' : 'active',
        inactiveSince: finiteOrNull(presence?.inactiveSince),
        inactiveUntil: finiteOrNull(presence?.inactiveUntil),
    };
}
function seatFinances(seat) {
    return {
        bankLoan: seat.bankLoan || null,
        bankLoanOffer: seat.bankLoanOffer || null,
        bankAccountTier: Number(seat.bankAccountTier) || 1,
        bankAccount: seat.bankAccount || null,
        bankAccountUpgrade: seat.bankAccountUpgrade || null,
        reservedCash: numberOrZero(seat.reservedCash),
        items: asFields(seat.items) || {},
        casinoNet: numberOrZero(seat.casinoNet),
        marketPositions: seat.marketPositions || {},
    };
}
export function projectSeat(seat, viewer, core) {
    return {
        ...seatIdentity(seat, viewer, core),
        cash: core?.cash ?? numberOrZero(seat.cash),
        finalNetWorth: finiteOrNull(seat.finalNetWorth),
        pos: core?.position ?? numberOrZero(seat.position),
        online: !seat.disconnected,
        presence: seatPresence(seat),
        bankrupt: Boolean(seat.bankrupt),
        spectating: Boolean(seat.spectating),
        inDebt: Boolean(seat.inDebt),
        bot: Boolean(seat.isBot),
        jailFree: numberOrZero(seat.jailFreeCards),
        ...seatFinances(seat),
        isHost: Boolean(seat.isHost),
        ready: seat.ready === true,
        avatarGrid: sanitizeAvatarGrid(seat.avatarGrid),
        botBrain: seat.botBrain || null,
        botDifficulty: seat.botDifficulty || null,
        personaStats: seat.personaStats || null,
    };
}
function sortedSeats(remote, game, viewer) {
    const order = Array.isArray(game.turnOrder) && game.turnOrder.length ? game.turnOrder : remote.map(seat => seat.id);
    return remote.map(seat => projectSeat(seat, viewer)).sort((a, b) => {
        if (a.clientId === viewer)
            return -1;
        if (b.clientId === viewer)
            return 1;
        return order.indexOf(a.serverId) - order.indexOf(b.serverId);
    });
}
export function projectSeatOrder(game, room, viewer, core) {
    const remote = Array.isArray(game.players) ? game.players : room.players || [];
    if (core) {
        // Core order/IDs come from the already-validated snapshot. Add the rest
        // of the legacy presentation fields without mutating that immutable core.
        const rawById = new Map(remote.map(seat => [seat.id, seat]));
        const players = core.seats.map(seat => {
            const raw = rawById.get(seat.serverId);
            if (!raw)
                throw new Error('Projected seat is absent from the source snapshot.');
            return projectSeat(raw, viewer, seat);
        });
        return { players, remote, turnIndex: core.turnIndex };
    }
    const players = sortedSeats(remote, game, viewer);
    return { players, remote, turnIndex: Math.max(0, players.findIndex(player => player.serverId === game.currentPlayerId)) };
}
export function projectDeedLayers(tiles, seats) {
    const owners = tiles.flatMap(tile => {
        const owner = tile.ownerId ? seats.find(seat => seat.serverId === tile.ownerId) : undefined;
        return owner ? [[tile.index, owner.id]] : [];
    });
    return {
        owners: Object.fromEntries(owners),
        houses: Object.fromEntries(tiles.map(tile => [tile.index, numberOrZero(tile.houseCount)])),
        mortgaged: Object.fromEntries(tiles.filter(tile => tile.mortgaged).map(tile => [tile.index, true])),
    };
}
export function projectJail(seats, viewer) {
    return Object.fromEntries(seats.filter(seat => seat.inJail)
        .map(seat => [seatId(seat, viewer), Number(seat.jailTurns) || 1]));
}
export function projectTurnStage(game) {
    return game.awaitingEndTurn || (game.hasRolled && !game.extraRollPending) ? 'end' : 'roll';
}
export function projectPendingPurchase(game, viewerId) {
    const offer = game.pendingPurchaseOffer;
    return offer?.playerId === viewerId ? offer?.tileIndex ?? null : null;
}
export function planTableWalks(players, previous, lastFlight, tileCount) {
    return players.flatMap(player => {
        const from = previous.get(player.id);
        const to = numberOrZero(player.pos);
        if (from == null || from === to || !((to - from + tileCount) % tileCount <= 12))
            return [];
        // Flights snap to the destination; a move need not depict a lap.
        if (lastFlight && player.serverId === lastFlight.playerId) {
            if (from === lastFlight.from && to === lastFlight.to)
                return [];
        }
        return [{ player, from, to }];
    });
}
