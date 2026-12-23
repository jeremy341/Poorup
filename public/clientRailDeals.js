// Deals tab view model: the legacy HTML rail and the React rail both print
// Generated from client-ts/clientRailDeals.ts. Do not edit directly.
// this projection of the room's trades, player contracts and bank credit.
import { avatarFaceView } from "./clientSprites.js";
import { TILES } from "./clientBoardData.js";
import { playerFinanceEnabled, isRentShare, contractLabel, collateralCreditSummary } from "./clientFinanceRules.js";
import { contractOfferRailActionCopy } from "./clientDealUi.js";
export function displayCash(player) {
    return Number(player?.visualCash ?? player?.cash ?? 0).toLocaleString();
}
function itemEntriesForPlayer(player) {
    const source = player?.items;
    if (Array.isArray(source))
        return source.filter((item) => !!item && typeof item === "object");
    if (!source || typeof source !== "object")
        return [];
    return Object.entries(source).map(([itemId, item]) => ({ itemId, ...(item || {}) }));
}
export function itemCountForPlayer(player) {
    return itemEntriesForPlayer(player).reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)), 0);
}
export function normalizeDealsFilter(value) {
    return value === "active" || value === "outgoing" ? value : "needs-you";
}
export function dealsPlayerRow(state, player, seed) {
    const deedCount = TILES.filter((t) => state.owners[t.i] === player.id).length;
    return {
        id: player.id,
        name: player.name,
        textColor: player.textColor,
        avatar: avatarFaceView(player, 4, seed),
        detail: `$${displayCash(player)} · ${deedCount} DEED${deedCount === 1 ? "" : "S"}`,
        canTrade: state.phase === "playing",
    };
}
function dealsDirectory(state, filter) {
    if (filter !== "needs-you")
        return null;
    if (!state.settings.trading)
        return { kind: "note", note: "TRADING IS OFF FOR THIS ROUND." };
    const others = state.players.filter((player) => player.id !== "p1");
    if (!others.length)
        return { kind: "note", note: "NO OTHER PLAYERS AT THE TABLE." };
    return {
        kind: "players",
        available: `${others.length} AVAILABLE`,
        rows: others.map((player) => dealsPlayerRow(state, player, state.players.indexOf(player))),
    };
}
function financeStatusText(loan) {
    if (!loan)
        return "NO DEBT";
    return String(loan.status).toUpperCase();
}
function repayAction(loan, disabled) {
    return { kind: "repay", remaining: Math.max(1, Math.floor(Number(loan.remaining) || 1)), disabled };
}
function takeAction(offer, disabled) {
    return { kind: "review", label: `REVIEW $${Number(offer.principal || 0).toLocaleString()} CREDIT`, disabled };
}
function bankLoanAction(state, loan, offer) {
    const disabled = state.phase !== "playing" || state.turnIndex !== 0;
    if (loan && ["active", "due"].includes(loan.status))
        return repayAction(loan, disabled);
    if (state.settings.bankLoans === true && offer?.available)
        return takeAction(offer, disabled);
    if (!loan && offer?.reason)
        return { kind: "unavailable", reason: offer.reason };
    return null;
}
function activeLoanMetrics(loan) {
    const remaining = `$${Number(loan.remaining || 0).toLocaleString()}`;
    const dueRound = loan.dueRound || "-";
    const collateral = loan.collateralName || "NONE";
    return [["STATUS", String(loan.status).toUpperCase()], ["REMAINING", remaining], ["DUE ROUND", dueRound], ["COLLATERAL", collateral]];
}
function offerMetrics(offer) {
    const advance = `$${Number(offer.principal || 0).toLocaleString()}`;
    const totalDue = `$${Number(offer.totalDue || 0).toLocaleString()}`;
    const collateral = offer.collateralName || "NONE";
    const interestRate = Number(offer.principal) > 0 ? `${(Number(offer.premium || 0) / Number(offer.principal) * 100).toFixed(0)}%` : "-";
    return [["ADVANCE", advance], ["INTEREST", `$${Number(offer.premium || 0).toLocaleString()} · ${interestRate}`], ["TOTAL DUE", totalDue], ["DUE ROUND", offer.dueRound ?? "-"], ["CURE ROUND", offer.cureRound ?? "-"], ["SEVERITY", String(offer.severity || "-").toUpperCase()], ["COLLATERAL", collateral]];
}
function bankLoanMetrics(loan, offer) {
    if (loan)
        return activeLoanMetrics(loan);
    if (offer?.available)
        return offerMetrics(offer);
    return [];
}
function paidLoanCopy(loan) {
    const paidRound = loan.paidRound || "-";
    return `PAID IN ROUND ${paidRound} · You may qualify for emergency credit again when cash is low.`;
}
function bankOfferCopy(offer) {
    if (offer?.available)
        return "Emergency liquidity is available. Read every term before accepting.";
    const reason = offer?.reason;
    if (reason)
        return reason;
    return "Bank credit is unavailable right now.";
}
function bankLoanCopy(loan, offer) {
    if (!loan)
        return offer?.available ? bankOfferCopy(offer) : "Emergency credit is unavailable right now.";
    if (loan.status === "defaulted")
        return "DEFAULTED · The bank has closed this credit line for the rest of the round.";
    if (loan.status === "paid")
        return paidLoanCopy(loan);
    return `Repay before round ${loan.dueRound}. The cure window ends after round ${loan.cureRound}.`;
}
function bankCredit(state) {
    const me = state.players[0];
    const loan = me?.bankLoan;
    const offer = me?.bankLoanOffer;
    if (state.settings.bankLoans === false && !loan && !offer)
        return null;
    return {
        open: Boolean(state.financeBankOpen),
        tone: loan?.status === "defaulted" ? "red" : "g300",
        status: financeStatusText(loan),
        metrics: bankLoanMetrics(loan, offer).map(([label, value]) => [label, String(value)]),
        copy: [bankLoanCopy(loan, offer), collateralCreditSummary(loan || offer)].filter(Boolean).join(" "),
        action: bankLoanAction(state, loan, offer),
    };
}
function outgoingContract(pending, localServerId) {
    if (!pending)
        return null;
    const contractDepth = Math.max(0, Math.floor(Number(pending.counterDepth) || 0));
    const lastProposerId = contractDepth % 2 === 0 ? pending.fromPlayerId : pending.toPlayerId;
    if (lastProposerId === localServerId)
        return pending;
    return null;
}
function contractContext(state) {
    const pending = state.playerContracts?.pending;
    const localServerId = state.players[0]?.serverId;
    return {
        offer: state.playerContractOffer,
        outgoing: outgoingContract(pending, localServerId),
        active: state.playerContracts?.active || [],
        localServerId,
    };
}
function contractOfferHybridCopy(offer) {
    if (offer.kind !== "hybrid")
        return "";
    const tile = TILES[Number(offer.propertyIndex)];
    const deed = tile ? " · " + tile.name : "";
    return " · CONVERTS " + Number(offer.conversionShare || 0) + "%" + deed;
}
function contractCounterpartyName(state, offer, localServerId) {
    if (localServerId == null)
        return "PLAYER";
    // A counteroffer does not swap the economic lender and borrower IDs.
    const viewerIsLender = offer.fromPlayerId === localServerId;
    if (!viewerIsLender && offer.toPlayerId !== localServerId)
        return "PLAYER";
    const otherId = viewerIsLender ? offer.toPlayerId : offer.fromPlayerId;
    const projectedName = viewerIsLender ? offer.toPlayerName : offer.fromPlayerName;
    if (projectedName)
        return projectedName;
    if (otherId == null)
        return "PLAYER";
    return state.players.find(player => player.serverId === otherId)?.name || "PLAYER";
}
function contractOfferCard(state, offer, localServerId) {
    if (!offer)
        return null;
    const interest = ["loan", "hybrid"].includes(offer.kind || "loan") ? ' · ' + Number(offer.premiumRate || 0) + '% TOTAL INTEREST' : "";
    return {
        kind: "card",
        key: "offer:" + offer.id,
        view: "contract:" + offer.id,
        className: "player-contract-offer deal-collapsed",
        title: contractLabel(offer).toUpperCase() + ' FROM ' + contractCounterpartyName(state, offer, localServerId),
        detail: '$' + Number(offer.amount || 0).toLocaleString() + ' ADVANCE' + interest + ' · ' + Number(offer.durationRounds || 0) + ' ROUNDS' + contractOfferHybridCopy(offer),
        action: contractOfferRailActionCopy(offer, localServerId ?? null),
    };
}
function contractOutgoingCard(state, outgoing, localServerId) {
    if (!outgoing)
        return null;
    return {
        kind: "card",
        key: "outgoing:" + outgoing.id,
        view: "contract:" + outgoing.id,
        className: "player-contract-offer is-outgoing deal-collapsed",
        title: 'CONTRACT SENT TO ' + contractCounterpartyName(state, outgoing, localServerId),
        detail: contractLabel(outgoing).toUpperCase() + ' · AWAITING REVIEW',
        action: contractOfferRailActionCopy(outgoing, localServerId ?? null),
    };
}
function tradeRailPresentation(trade, outgoing) {
    const other = outgoing ? trade.toPlayerName : trade.fromPlayerName;
    const cash = Number(outgoing ? trade.giveCash : trade.requestCash) || 0;
    const deeds = (outgoing ? trade.givePropertyIndexes : trade.requestPropertyIndexes) || [];
    const headline = `$${cash.toLocaleString()} CASH · ${deeds.length} DEED${deeds.length === 1 ? "" : "S"}`;
    return { other: other || "PLAYER", headline };
}
const TRADE_OFFER_COPY = {
    outgoing: { cssClass: "is-outgoing", direction: "TO ", status: "AWAITING REVIEW", action: "ADJUST OR CANCEL" },
    incoming: { cssClass: "", direction: "FROM ", status: "NEEDS YOU", action: "ACCEPT OR NEGOTIATE" },
};
function tradeCard(trade, localServerId) {
    if (!trade)
        return null;
    const outgoing = trade.fromPlayerId === localServerId;
    const copy = outgoing ? TRADE_OFFER_COPY.outgoing : TRADE_OFFER_COPY.incoming;
    const { other, headline } = tradeRailPresentation(trade, outgoing);
    return {
        kind: "card",
        key: "trade:" + trade.id,
        view: "trade:" + trade.id,
        className: "player-contract-offer deal-collapsed " + copy.cssClass,
        title: "TRADE " + copy.direction + other,
        detail: headline + " · " + copy.status,
        action: "VIEW DEAL · " + copy.action,
    };
}
function contractHybridDetail(contract) {
    if (contract.status === "converted") {
        return Number(contract.conversionShare || 0) + "% EQUITY · CONVERTED";
    }
    const remaining = Number(contract.remaining || 0).toLocaleString();
    const dueRound = Number(contract.dueRound || 0);
    const conversion = Number(contract.conversionShare || 0);
    return "$" + remaining + " REMAINING · DUE R" + dueRound + " · CONVERTS " + conversion + "%";
}
// Third-party rows are redacted server-side (no amounts), so they render a
// neutral status line, not garbage zeros.
function contractDetailRedacted(contract) {
    if (contract.remaining != null)
        return false;
    return contract.equityShare == null;
}
function contractRowDetail(contract) {
    if (contractDetailRedacted(contract)) {
        return String(contract.status || "active").toUpperCase() + " · PRIVATE TERMS";
    }
    if (contract.kind === "loan") {
        const remaining = Number(contract.remaining || 0).toLocaleString();
        const dueRound = Number(contract.dueRound || 0);
        return "$" + remaining + " REMAINING · DUE R" + dueRound;
    }
    if (contract.kind === "hybrid")
        return contractHybridDetail(contract);
    return contractEquityDetail(contract);
}
function contractEquityDetail(contract) {
    const share = Number(contract.equityShare || 0) + (isRentShare(contract) ? "% RENT SHARE" : "% LEGACY EQUITY");
    if (contract.expiresRound == null)
        return share;
    return share + (isRentShare(contract) ? " · EXPIRES AT START R" : " · EXPIRES R") + Number(contract.expiresRound);
}
function contractDebtKind(kind) {
    if (kind === "loan")
        return true;
    return kind === "hybrid";
}
function contractRepayableStatus(contract) {
    if (contract.status === "active")
        return true;
    return contract.status === "due";
}
function contractRepayMax(contract, localServerId) {
    if (!contractDebtKind(contract.kind))
        return null;
    if (!contractRepayableStatus(contract))
        return null;
    if (contract.toPlayerId !== localServerId)
        return null;
    return Math.max(1, Math.floor(Number(contract.remaining) || 1));
}
function contractRow(contract, localServerId) {
    const kind = contractLabel(contract).toUpperCase();
    const from = contract.fromPlayerName || "PLAYER";
    const to = contract.toPlayerName || "PLAYER";
    return {
        kind: "contract",
        key: "contract:" + contract.id,
        id: contract.id,
        title: kind + ' · ' + from + ' → ' + to,
        detail: contractRowDetail(contract),
        repayMax: contractRepayMax(contract, localServerId),
    };
}
function isMyDueDebt(contract, localServerId) {
    if (contract.status !== "due")
        return false;
    if (contract.toPlayerId !== localServerId)
        return false;
    return true;
}
function financeMyDueDebts(active, localServerId) {
    return active.filter((contract) => isMyDueDebt(contract, localServerId));
}
function byCureRound(a, b) {
    return Number(a.cureRound || 0) - Number(b.cureRound || 0);
}
function financeSortedDueDebts(dueDebts) {
    return [...dueDebts].sort(byCureRound);
}
function isOwedByYou(contract, localServerId) {
    if (!contractDebtKind(contract.kind))
        return false;
    if (contract.toPlayerId !== localServerId)
        return false;
    return true;
}
function isOwedToYou(contract, localServerId) {
    if (contract.fromPlayerId !== localServerId)
        return false;
    return true;
}
function isMyEquityHolder(state, holderId, localServerId) {
    if (holderId === localServerId)
        return true;
    const me = state.players[0];
    if (!me)
        return false;
    if (holderId === me.id)
        return true;
    return false;
}
function financeEquityEntries(state, localServerId) {
    const found = [];
    const tiles = state.serverTiles || [];
    for (const serverTile of tiles) {
        const shares = serverTile.equityShares || [];
        for (const entry of shares) {
            if (isMyEquityHolder(state, entry.holderId, localServerId))
                found.push({ tile: serverTile, share: entry.share, contractId: entry.contractId, rentShareVersion: entry.rentShareVersion });
        }
    }
    return found;
}
function financeEquityTileName(serverTile) {
    const tile = TILES[Number(serverTile.index)];
    if (tile)
        return tile.name;
    return "DEED";
}
function equityRow(state, entry, position) {
    const name = financeEquityTileName(entry.tile);
    const share = Number(entry.share || 0);
    const label = Number(entry.rentShareVersion) === 1 || isRentShare(state.playerContracts?.active?.find(contract => contract.id === entry.contractId)) ? "RENT SHARE HELD" : "LEGACY EQUITY HELD";
    return { kind: "share", key: "share:" + position, title: name + ' · ' + share + '%', detail: label, viewId: entry.contractId || null };
}
function present(items) {
    return items.filter((item) => item !== null);
}
/** A labelled group exists only when it has something to show. */
function groups(...entries) {
    return entries.filter(([, items]) => items.length > 0).map(([label, items]) => ({ label, items }));
}
function normalizeDirectTradeOffer(offer) {
    if (!offer)
        return null;
    return {
        ...offer,
        fromPlayerId: offer.fromPlayerId || offer.from,
        toPlayerId: offer.toPlayerId || offer.to,
        givePropertyIndexes: offer.givePropertyIndexes || offer.giveDeeds || [],
        requestPropertyIndexes: offer.requestPropertyIndexes || offer.wantDeeds || [],
        requestCash: offer.requestCash ?? offer.wantCash ?? 0,
    };
}
function tradeIncludesViewer(trade, localServerId) {
    return trade.fromPlayerId === localServerId || trade.toPlayerId === localServerId
        || trade.from === localServerId || trade.to === localServerId;
}
function railTradeForViewer(state, localServerId) {
    const incoming = (state.offers || []).find(offer => offer?.id && (offer.toPlayerId === localServerId || offer.to === localServerId));
    const trade = state.pendingTrade || normalizeDirectTradeOffer(incoming);
    return trade && tradeIncludesViewer(trade, localServerId) ? trade : null;
}
function needsZone(state, { ctx, dueDebts, incoming }) {
    const rows = financeSortedDueDebts(dueDebts).map((contract) => contractRow(contract, ctx.localServerId));
    return {
        lead: groups(["TRADE", present([tradeCard(incoming, ctx.localServerId)])]),
        zone: {
            heading: "NEEDS YOU",
            empty: "Nothing needs you.",
            groups: groups([null, present([contractOfferCard(state, ctx.offer, ctx.localServerId), ...rows])]),
        },
    };
}
function outgoingZone(state, { ctx, trade }) {
    const ownTrade = trade && trade.fromPlayerId === ctx.localServerId ? trade : null;
    return {
        lead: [],
        zone: {
            heading: "OUTGOING",
            empty: "No offers waiting for review.",
            groups: groups(["TRADE", present([tradeCard(ownTrade, ctx.localServerId)])], ["CONTRACT", present([contractOutgoingCard(state, ctx.outgoing, ctx.localServerId)])]),
        },
    };
}
function positionsZone(state, { ctx }) {
    const rows = (mine) => ctx.active
        .filter((contract) => mine(contract, ctx.localServerId))
        .map((contract) => contractRow(contract, ctx.localServerId));
    const shares = financeEquityEntries(state, ctx.localServerId).map((entry, position) => equityRow(state, entry, position));
    return {
        lead: [],
        zone: {
            heading: "YOUR POSITIONS",
            empty: "No live deals. Send one when ready.",
            groups: groups(["OWED BY YOU", rows(isOwedByYou)], ["OWED TO YOU", rows(isOwedToYou)], ["YOUR SHARES", shares]),
        },
    };
}
const CONTRACT_ZONES = {
    "needs-you": needsZone,
    outgoing: outgoingZone,
    active: positionsZone,
};
export function dealContracts(state, filter) {
    const ctx = contractContext(state);
    const dueDebts = financeMyDueDebts(ctx.active, ctx.localServerId);
    const trade = railTradeForViewer(state, ctx.localServerId);
    const incoming = trade && trade.toPlayerId === ctx.localServerId ? trade : null;
    const needs = (ctx.offer ? 1 : 0) + dueDebts.length + (incoming ? 1 : 0);
    return {
        summary: `${needs} NEED YOU · ${ctx.active.length} ACTIVE`,
        ...CONTRACT_ZONES[filter](state, { ctx, dueDebts, trade, incoming }),
        canSend: playerFinanceEnabled(state.settings),
    };
}
export function dealsProjection(state, filter) {
    return {
        kind: "deals",
        filter,
        directory: dealsDirectory(state, filter),
        ...dealContracts(state, filter),
        bank: filter === "outgoing" ? null : bankCredit(state),
    };
}
