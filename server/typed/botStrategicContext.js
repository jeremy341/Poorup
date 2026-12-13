export const BOT_CONTEXT_VERSION = 'bot-context-v6';
export const BOT_RULE_VERSION = 'bot-policy-v3';
// Canonical seat label: 'self' plus one 'opponent-N' per other seat, in seating order. The number counts opponents only,
// so it never depends on where the bot sits. Every seat-keyed field resolves through this one function; a second numbering
// scheme would make the planner's seat lookups (opponentIsJailed) miss every time.
export function seatOf(game, bot, playerId) {
    if (!playerId)
        return 'bank';
    if (playerId === bot.id)
        return 'self';
    // Position among the opponents (every seat except the bot), found without building the opponent list per call.
    let opponentIndex = -1;
    let seen = 0;
    for (const player of game.players || []) {
        if (player.id === bot.id)
            continue;
        if (player.id === playerId) {
            opponentIndex = seen;
            break;
        }
        seen += 1;
    }
    return opponentIndex < 0 ? 'unknown' : `opponent-${opponentIndex + 1}`;
}
export function createBotStrategicContext({ playerFinanceEnabled, rentShareConstructionAllowed, JAIL_FINE, JAIL_MAX_TURNS, START_PASS_CASH, START_TILE_INDEX, decksForVariant, MARKET_FEE_RATE, marketQuoteHistorySnapshot, COMPLEXITY_RANK, MARGIN_MAINTENANCE_RATE, summarizePublicActionProfile, PUBLIC_ACTION_PROFILE_PRODUCTION_ENABLED, }) {
    function integer(value, fallback = 0) {
        const number = Number(value);
        return Number.isFinite(number) ? Math.floor(number) : fallback;
    }
    function nonNegative(value) {
        return Math.max(0, integer(value));
    }
    function cashBand(cash, startingCash) {
        const value = Number(cash) || 0;
        const baseline = Math.max(1, Number(startingCash) || 1500);
        if (value <= 0)
            return 'empty';
        if (value < baseline * 0.35)
            return 'low';
        if (value < baseline)
            return 'steady';
        return 'strong';
    }
    function tileView(game, bot, tile) {
        if (!tile)
            return null;
        return {
            index: tile.index,
            tileId: tile.tileId || null,
            name: tile.name,
            type: tile.type,
            group: tile.group || null,
            ownerSeat: seatOf(game, bot, tile.ownerId),
            price: nonNegative(tile.price),
            // Tax tiles carry their bill in `amount`; without it the planner priced them at $0.
            ...(tile.type === 'tax' ? { amount: nonNegative(tile.amount) } : {}),
            rent: nonNegative(tile.rent),
            houseCount: Math.max(0, Math.min(5, integer(tile.houseCount))),
            mortgaged: tile.mortgaged === true,
            constructionBlocked: !rentShareConstructionAllowed(game, tile),
            equityShares: Array.isArray(tile.equityShares) && tile.equityShares.length > 0
        };
    }
    function ownPropertyView(game, bot) {
        return (bot.properties || [])
            .map(index => tileView(game, bot, game.getTile(index)))
            .filter(tile => tile !== null);
    }
    function contractView(contract, bot) {
        const borrower = contract.toPlayerId === bot.id;
        return {
            id: String(contract.id || '').slice(0, 80),
            kind: contract.kind,
            rulesVersion: contract.rulesVersion ?? null,
            rentShareVersion: contract.rentShareVersion ?? null,
            expiresRound: contract.expiresRound ?? null,
            role: borrower ? 'borrower' : 'lender',
            status: contract.status,
            amount: nonNegative(contract.amount),
            remaining: nonNegative(contract.remaining),
            premiumRate: Math.max(0, Number(contract.premiumRate) || 0),
            durationRounds: nonNegative(contract.durationRounds),
            dueRound: contract.dueRound == null ? null : nonNegative(contract.dueRound),
            propertyIndex: contract.propertyIndex ?? null,
            collateralTileIndex: contract.collateralTileIndex ?? null,
            equityShare: Math.max(0, Number(contract.equityShare) || 0),
            conversionShare: Math.max(0, Number(contract.conversionShare) || 0)
        };
    }
    function ownContractView(game, bot) {
        return (game.playerContracts || [])
            .filter(contract => contract.fromPlayerId === bot.id || contract.toPlayerId === bot.id)
            .slice(0, 20)
            .map(contract => contractView(contract, bot));
    }
    function ownLoanView(bot) {
        if (!bot.bankLoan)
            return null;
        return {
            status: bot.bankLoan.status,
            principal: nonNegative(bot.bankLoan.principal),
            remaining: nonNegative(bot.bankLoan.remaining),
            dueRound: bot.bankLoan.dueRound == null ? null : nonNegative(bot.bankLoan.dueRound),
            cureRound: bot.bankLoan.cureRound == null ? null : nonNegative(bot.bankLoan.cureRound),
            collateralTileIndex: bot.bankLoan.collateralTileIndex ?? null,
            severity: bot.bankLoan.severity || null
        };
    }
    function ownMarketView(bot) {
        return Object.fromEntries(Object.entries(bot.marketPositions || {}).map(([id, position]) => [
            String(id).slice(0, 40),
            {
                quantity: nonNegative(position?.quantity),
                averageCost: Math.max(0, Number(position?.averageCost) || 0),
                realizedPnl: Number(position?.realizedPnl) || 0
            }
        ]));
    }
    function marketExpansionPositionView(position, extra = {}) {
        return {
            quantity: nonNegative(position?.quantity),
            averageCost: Math.max(0, Number(position?.averageCost) || 0),
            ...extra
        };
    }
    function marginPositionsView(bot) {
        return Object.fromEntries(Object.entries(bot.marginPositions || {}).map(([id, position]) => [
            String(id).slice(0, 40),
            marketExpansionPositionView(position)
        ]));
    }
    function shortPositionsView(bot) {
        return Object.fromEntries(Object.entries(bot.shortPositions || {}).map(([id, position]) => [
            String(id).slice(0, 40),
            {
                quantity: nonNegative(position?.quantity),
                entryQuote: Math.max(0, Number(position?.entryQuote) || 0),
                collateral: nonNegative(position?.collateral),
                borrowFee: nonNegative(position?.borrowFee)
            }
        ]));
    }
    function optionPositionView(option) {
        return {
            id: String(option.id || '').slice(0, 80),
            instrumentId: option.instrumentId,
            side: option.side,
            role: option.role,
            quantity: nonNegative(option.quantity),
            strike: nonNegative(option.strike),
            premium: nonNegative(option.premium),
            reserveHeld: nonNegative(option.reserveHeld),
            maxPayout: nonNegative(option.maxPayout),
            expiryRound: nonNegative(option.expiryRound),
            status: option.status,
            exercised: option.exercised === true
        };
    }
    // The short book ships the shape the planner resolves by key
    // (botFuturePlanner.js: shorts.positions + shorts.reservedCash). A flat
    // instrument map made every real cover-short project as unsupported.
    function shortBookView(bot) {
        const positions = shortPositionsView(bot);
        const reservedCash = Object.values(positions)
            .reduce((sum, position) => sum + nonNegative(position.collateral), 0);
        return { reservedCash, positions };
    }
    function ownMarketExpansionView(bot) {
        return {
            margin: {
                balance: nonNegative(bot.marginBalance),
                maintenance: nonNegative(bot.marginMaintenance),
                collateral: nonNegative(bot.marginCollateral),
                positions: marginPositionsView(bot)
            },
            shorts: shortBookView(bot),
            shortDefaultDebt: nonNegative(bot.shortDefaultDebt),
            options: (bot.optionPositions || []).slice(0, 12).map(optionPositionView)
        };
    }
    function ownCasinoView(bot) {
        return {
            net: integer(bot.casinoNet),
            bets: Array.isArray(bot.casinoLedger) ? bot.casinoLedger.length : 0,
            betsThisRound: nonNegative(bot.casinoBetsThisRound),
            allIn: bot.casinoAllIn === true,
            oneDollar: bot.casinoOneDollar === true
        };
    }
    function cardExpectedCash(deck, playerCount) {
        const opponents = Math.max(0, Number(playerCount || 1) - 1);
        if (!Array.isArray(deck) || !deck.length)
            return 0;
        const deltas = {
            collect: amount => amount,
            collectStart: amount => amount,
            pay: amount => -amount,
            collectFromEach: amount => amount * opponents,
            payEach: amount => -amount * opponents
        };
        const total = deck.reduce((sum, card) => sum + (deltas[card.action]?.(Number(card.amount) || 0) || 0), 0);
        return Math.round((total / deck.length) * 100) / 100;
    }
    function moveToCardMovement(card, game) {
        return { action: 'moveTo', tileIndex: card.tileIndex, tileId: card.tileId || game.getTile?.(card.tileIndex)?.tileId || null };
    }
    function jailCardMovement(game) {
        return { action: 'goToJail', tileIndex: game.tiles?.find(tile => tile.type === 'jail')?.index ?? null };
    }
    function publicCardMovement(card, game) {
        switch (card.action) {
            case 'moveTo': return moveToCardMovement(card, game);
            case 'collectStart': return { action: card.action, tileIndex: START_TILE_INDEX };
            case 'moveBack': return { action: card.action, steps: nonNegative(card.steps) };
            case 'nearestRailroad':
            case 'nearestUtility':
                return { action: card.action, multiplier: nonNegative(card.multiplier) };
            case 'goToJail': return jailCardMovement(game);
            default: return null;
        }
    }
    function movementSortValue(movement) {
        return Number(movement.tileIndex ?? movement.steps ?? movement.multiplier ?? 0);
    }
    function comparePublicMovement(a, b) {
        return a.action.localeCompare(b.action) || movementSortValue(a) - movementSortValue(b);
    }
    function publicMovementDistribution(deck, game) {
        const grouped = new Map();
        (deck || []).forEach(card => {
            const movement = publicCardMovement(card, game);
            if (!movement)
                return;
            const key = JSON.stringify(movement);
            const entry = grouped.get(key) || { ...movement, count: 0 };
            entry.count += 1;
            grouped.set(key, entry);
        });
        return [...grouped.values()].sort(comparePublicMovement);
    }
    function opponentView(game, bot, player) {
        const seatIndex = Array.isArray(game?.players) ? game.players.indexOf(player) : -1;
        const publicActionProfile = PUBLIC_ACTION_PROFILE_PRODUCTION_ENABLED
            ? summarizePublicActionProfile(game.publicActionHistory, seatIndex, game.roundNumber)
            : { status: 'unknown', effectiveSampleWeight: 0, confidence: 0, actionFrequencies: null };
        return {
            seat: seatOf(game, bot, player.id),
            kind: player.isBot ? 'cpu' : 'player',
            position: nonNegative(player.position),
            cashBand: cashBand(player.cash, game.settings?.startingCash),
            cashExactBucket: Math.floor(Math.max(0, Number(player.cash) || 0) / 25) * 25,
            propertyCount: Array.isArray(player.properties) ? player.properties.length : 0,
            completeGroups: typeof game.hasFullSet === 'function' && typeof game.playerGroups === 'function'
                ? game.playerGroups(player).filter(group => game.hasFullSet(player.id, group)).length
                : 0,
            nearGroups: nearOpponentGroups(game, player).slice(0, 3),
            desire: opponentDesire(game, player),
            publicActionProfile,
            stance: typeof player.lastVoteChoice === 'string' ? player.lastVoteChoice.slice(0, 40) : null,
            inJail: player.inJail === true,
            bankrupt: player.bankrupt === true,
            disconnected: player.disconnected === true
        };
    }
    // Nearest completions for an opponent: owned/total per group, most urgent
    // first. Powers the AI's "don't feed the finisher" reasoning.
    function nearOpponentGroups(game, player) {
        const groups = [...new Set((game.tiles || []).map(tile => tile?.group).filter((group) => Boolean(group)))];
        const out = [];
        for (const group of groups) {
            const tiles = typeof game.getGroupTiles === 'function' ? game.getGroupTiles(group) : [];
            if (!tiles?.length)
                continue;
            const owned = tiles.filter(tile => tile?.ownerId === player?.id).length;
            if (!owned || owned >= tiles.length)
                continue;
            out.push({ group, owned, total: tiles.length });
        }
        return out.sort((a, b) => b.owned / b.total - a.owned / a.total).slice(0, 3);
    }
    function opponentDesire(game, player) {
        if (!player)
            return 'drifter';
        const cash = Math.max(0, Math.floor(Number(player.cash) || 0));
        const starting = Math.max(1, Number(game?.settings?.startingCash) || 1500);
        if (game?.pendingPayment?.playerId === player.id || cash < starting * 0.35)
            return 'survivor';
        return 'contender';
    }
    function turnView(game, bot) {
        const order = Array.isArray(game.turnOrder) ? game.turnOrder : [];
        const botTurnIndex = order.indexOf(bot.id);
        return {
            currentSeat: seatOf(game, bot, game.currentPlayerId),
            selfTurnIndex: botTurnIndex < 0 ? null : botTurnIndex,
            turnCount: order.length,
            hasRolled: game.hasRolled === true,
            awaitingEndTurn: game.awaitingEndTurn === true,
            extraRollPending: game.extraRollPending === true,
            lastDice: Array.isArray(game.lastDice) ? game.lastDice.map(nonNegative).slice(0, 2) : [0, 0]
        };
    }
    function recentBotDecisions(game, bot) {
        if (!Array.isArray(game?.botDecisionTrace))
            return [];
        return game.botDecisionTrace
            .filter(entry => entry?.botId === bot.id)
            .slice(-6)
            .map(entry => ({
            sequence: nonNegative(entry.sequence ?? entry.decisionSequence),
            phase: String(entry.phase || 'unknown').slice(0, 24),
            actionId: typeof entry.actionId === 'string' ? entry.actionId.slice(0, 80) : null,
            fallback: entry.fallback === true,
            success: entry.success !== false,
            strategicScore: Number.isFinite(Number(entry.strategicScore)) ? Number(entry.strategicScore) : null,
            reasonCode: typeof entry.reasonCode === 'string' ? entry.reasonCode.slice(0, 40) : null
        }));
    }
    function incrementDecisionRate(map, key, identity, success) {
        const row = map.get(key) || { ...identity, attempts: 0, successes: 0 };
        row.attempts += 1;
        row.successes += success ? 1 : 0;
        map.set(key, row);
    }
    function botDecisionMemory(game, bot) {
        const entries = Array.isArray(game?.botDecisionTrace)
            ? game.botDecisionTrace.filter(entry => entry?.botId === bot.id)
            : [];
        const byAction = new Map();
        const byPhase = new Map();
        entries.forEach(entry => {
            const action = String(entry.actionId || 'unknown').slice(0, 80);
            const phase = String(entry.phase || 'unknown').slice(0, 24);
            const success = entry.success !== false;
            incrementDecisionRate(byAction, action, { actionId: action }, success);
            incrementDecisionRate(byPhase, phase, { phase }, success);
        });
        return {
            decisions: entries.length,
            successes: entries.filter(entry => entry.success !== false).length,
            failures: entries.filter(entry => entry.success === false).length,
            actionRates: [...byAction.values()].slice(-8),
            phaseRates: [...byPhase.values()].slice(-8)
        };
    }
    function participantRole(item, bot) {
        if (item?.toPlayerId === bot.id)
            return 'recipient';
        if (item?.fromPlayerId === bot.id)
            return 'sender';
        return 'other';
    }
    function paymentObligation(game, bot) {
        const item = game.pendingPayment;
        return item ? { ownerSeat: seatOf(game, bot, item.playerId), amountRemaining: nonNegative(item.amountRemaining), creditorSeat: seatOf(game, bot, item.creditorId) } : null;
    }
    function purchaseObligation(game, bot) {
        const item = game.pendingPurchaseOffer;
        return item ? { ownerSeat: seatOf(game, bot, item.playerId), tileIndex: item.tileIndex ?? null, price: nonNegative(typeof game.getTile === 'function' ? game.getTile(item.tileIndex)?.price : 0) } : null;
    }
    function sponsorshipObligation(game, bot) {
        const item = game.pendingSponsoredPurchase;
        if (!item)
            return null;
        return {
            ownerSeat: seatOf(game, bot, item.buyerId),
            tileIndex: item.tileIndex ?? null,
            price: nonNegative(typeof game.getTile === 'function' ? game.getTile(item.tileIndex)?.price : item.price),
            totalContributed: nonNegative(item.contributions?.reduce((sum, entry) => sum + Number(entry.amount || 0), 0)),
            contributionCount: Array.isArray(item.contributions) ? item.contributions.length : 0
        };
    }
    function auctionObligation(game, bot) {
        const item = game.auction;
        return item ? { tileIndex: item.propertyTile?.index ?? null, highestBid: nonNegative(item.highestBid), highestBidderSeat: seatOf(game, bot, item.highestBidderId), participantCount: Array.isArray(item.participants) ? item.participants.length : 0 } : null;
    }
    function tradeObligation(game, bot) {
        const item = game.pendingTrade;
        if (!item)
            return null;
        const sender = item.fromPlayerId === bot.id;
        return {
            role: participantRole(item, bot),
            giveCash: nonNegative(sender ? item.giveCash : item.requestCash),
            requestCash: nonNegative(sender ? item.requestCash : item.giveCash),
            givePropertyIndexes: (sender ? item.givePropertyIndexes || [] : item.requestPropertyIndexes || []).slice(0, 12),
            requestPropertyIndexes: (sender ? item.requestPropertyIndexes || [] : item.givePropertyIndexes || []).slice(0, 12),
            counterDepth: nonNegative(item.counterDepth)
        };
    }
    function contractObligation(game, bot) {
        const item = game.pendingPlayerContract;
        if (!item)
            return null;
        const role = participantRole(item, bot);
        // Other seats can see that a contract is pending, but its negotiated terms
        // are private to the participants, matching playerContractSummary.
        if (role === 'other')
            return { role, kind: item.kind, status: item.status };
        return {
            role,
            kind: item.kind,
            rulesVersion: item.rulesVersion ?? null,
            rentShareVersion: item.rentShareVersion ?? null,
            expiresRound: item.expiresRound ?? null,
            amount: nonNegative(item.amount),
            premiumRate: Math.max(0, Number(item.premiumRate) || 0),
            durationRounds: nonNegative(item.durationRounds),
            propertyIndex: item.propertyIndex ?? null,
            collateralTileIndex: item.collateralTileIndex ?? null,
            equityShare: Math.max(0, Number(item.equityShare) || 0),
            equityControl: item.equityControl || null,
            conversionShare: Math.max(0, Number(item.conversionShare) || 0),
            permanent: item.kind === 'equity' && item.rentShareVersion !== 1 && item.expiresRound == null
        };
    }
    function obligationView(game, bot) {
        return {
            payment: paymentObligation(game, bot),
            purchase: purchaseObligation(game, bot),
            sponsorship: sponsorshipObligation(game, bot),
            auction: auctionObligation(game, bot),
            trade: tradeObligation(game, bot),
            contract: contractObligation(game, bot)
        };
    }
    function firstTruthyOr(values, fallback) {
        return values.find(Boolean) || fallback;
    }
    function rulesetMetadata(game) {
        const settings = game.settings || {};
        const rules = game.ruleset || {};
        return {
            rulesProfile: settings.rulesProfile === 'advanced' ? 'advanced' : 'standard',
            playerFinance: playerFinanceEnabled(game),
            boardVariant: firstTruthyOr([game.boardVariant, settings.boardVariant], 'standard-40'),
            rulesetRevision: firstTruthyOr([rules.rulesetRevision, settings.rulesetRevision], 1),
            rulesetDigest: typeof game.rulesetDigest === 'string' ? game.rulesetDigest.slice(0, 200) : null
        };
    }
    // The borrowable pool is room-global (game.marketShortInventory), not a per-seat allowance: every seat shortens from the
    // same units, and each open short permanently consumes them. Report it as a live per-instrument map so the bot never plans
    // a short the table cannot fill.
    function shortInventoryView(game) {
        return Object.fromEntries(Object.entries(game?.marketShortInventory || {})
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([id, units]) => [String(id).slice(0, 40), nonNegative(units)]));
    }
    function marketRulesView(game) {
        const settings = game.settings || {};
        const complexity = String(settings.marketComplexity || 'basic').toLowerCase();
        const rank = COMPLEXITY_RANK[complexity] || 0;
        return {
            enabled: settings.market === true,
            feeRate: MARKET_FEE_RATE,
            complexity,
            margin: rank >= COMPLEXITY_RANK.margin,
            shorting: rank >= COMPLEXITY_RANK.shorting,
            derivatives: rank >= COMPLEXITY_RANK.derivatives,
            borrowableUnits: shortInventoryView(game),
            maintenanceRate: MARGIN_MAINTENANCE_RATE
        };
    }
    function rulesDigest(game) {
        const settings = game.settings || {};
        const effects = typeof game.activeEventEffects === 'function' ? game.activeEventEffects() : {};
        const casinoLimits = typeof game.casinoLimits === 'function' ? game.casinoLimits() : {};
        const decks = decksForVariant(game.boardVariant);
        return {
            version: BOT_RULE_VERSION,
            boardSize: Array.isArray(game.tiles) ? game.tiles.length : 40,
            ...rulesetMetadata(game),
            startTileIndex: START_TILE_INDEX,
            passStartCash: START_PASS_CASH,
            doubleGo: settings.doubleGo === true,
            doubleRent: settings.doubleRent === true,
            jailFine: JAIL_FINE,
            jailMaxTurns: JAIL_MAX_TURNS,
            jailTileIndex: Array.isArray(game.tiles) ? game.tiles.find(tile => tile.type === 'jail')?.index ?? null : null,
            purchaseReserve: 120,
            evenBuild: settings.evenBuild !== false,
            noRentWhileInPrison: settings.noRentWhileInPrison === true,
            auction: settings.auction === true,
            trading: settings.trading !== false && effects.tradingEnabled !== false,
            bankLoans: settings.bankLoans !== false,
            bankLoanSeverity: settings.bankLoanSeverity || 'predatory',
            sponsorship: { enabled: playerFinanceEnabled(game), giftsOnly: true, forcedPurchase: true, loanOrEquity: false },
            casino: { enabled: settings.casino === true, ...casinoLimits, loanBackedCashAllowed: false },
            market: marketRulesView(game),
            cards: {
                surpriseCount: decks.surprise.length,
                treasureCount: decks.treasure.length,
                surpriseExpectedCash: cardExpectedCash(decks.surprise, game.players?.length),
                treasureExpectedCash: cardExpectedCash(decks.treasure, game.players?.length),
                surpriseMovement: publicMovementDistribution(decks.surprise, game),
                treasureMovement: publicMovementDistribution(decks.treasure, game)
            },
            globalEvents: { enabled: Boolean(settings.globalEvents), activeEffects: { ...effects } }
        };
    }
    function eventView(game, bot) {
        const event = game.globalEvent;
        if (!event)
            return null;
        return {
            id: event.id,
            title: event.title,
            category: event.category,
            phase: event.phase,
            startedRound: nonNegative(event.startedRound),
            roundsRemaining: nonNegative(event.roundsRemaining),
            durationRounds: nonNegative(event.durationRounds),
            effects: { ...(event.effects || {}) },
            targetSeat: seatOf(game, bot, event.targetPlayerId),
            resolvedChoice: typeof event.resolvedChoice === 'string' ? event.resolvedChoice : null,
            choices: Array.isArray(event.choices) ? event.choices.slice(0, 6).map(choice => ({
                id: choice.id,
                label: choice.label,
                description: choice.description
            })) : null
        };
    }
    function boardViews(game, safeBot) {
        if (!Array.isArray(game?.tiles) || typeof game?.getTile !== 'function')
            return [];
        return game.tiles.map(tile => tileView(game, safeBot, tile)).filter(tile => tile !== null);
    }
    function opponentViews(game, safeBot, players) {
        return players
            .filter(player => player.id !== safeBot.id)
            .slice(0, 6)
            .map(player => opponentView(game, safeBot, player));
    }
    function currentTileView(game, safeBot) {
        if (typeof game?.getTile !== 'function')
            return null;
        return tileView(game, safeBot, game.getTile(safeBot.position));
    }
    function ownPropertiesView(game, safeBot) {
        if (typeof game?.getTile !== 'function')
            return [];
        return ownPropertyView(game, safeBot);
    }
    function completeGroupView(game, safeBot) {
        if (typeof game?.playerGroups !== 'function' || typeof game?.hasFullSet !== 'function')
            return [];
        return game.playerGroups(safeBot).filter(group => game.hasFullSet(safeBot.id, group));
    }
    function botStateView(game, safeBot) {
        const ownProperties = ownPropertiesView(game, safeBot);
        return {
            position: nonNegative(safeBot.position),
            currentTile: currentTileView(game, safeBot),
            cash: nonNegative(safeBot.cash),
            properties: ownProperties,
            propertyCount: ownProperties.length,
            completeGroups: completeGroupView(game, safeBot),
            buildingCount: typeof game?.buildingsForMaintenance === 'function' ? game.buildingsForMaintenance(safeBot) : 0,
            buildActionsThisTurn: nonNegative(safeBot.buildActionsThisTurn),
            inJail: safeBot.inJail === true,
            jailTurns: nonNegative(safeBot.jailTurns),
            jailFreeCards: nonNegative(safeBot.jailFreeCards),
            bankLoan: ownLoanView(safeBot),
            contracts: typeof game?.playerContracts !== 'undefined' ? ownContractView(game, safeBot) : [],
            marketPositions: ownMarketView(safeBot),
            marketExpansion: ownMarketExpansionView(safeBot),
            casino: ownCasinoView(safeBot)
        };
    }
    function contextProgressView(game, phase, decisionSequence) {
        return {
            contextVersion: BOT_CONTEXT_VERSION,
            phase,
            roundNumber: nonNegative(game?.roundNumber),
            decisionSequence: nonNegative(decisionSequence),
        };
    }
    function marketContextView(game) {
        const safeGame = game || {};
        return {
            marketQuotes: { ...(game?.marketQuotes || {}) },
            marketQuoteHistory: marketQuoteHistorySnapshot(safeGame).slice(-12),
            rulesDigest: rulesDigest(safeGame),
        };
    }
    function buildBotStrategicContext(game, bot, phase = 'pre-roll', decisionSequence = 0) {
        const players = Array.isArray(game?.players) ? game.players : [];
        const safeBot = bot || {};
        const safeGame = game || {};
        const board = boardViews(game, safeBot);
        const opponents = opponentViews(game, safeBot, players);
        return {
            ...contextProgressView(game, phase, decisionSequence),
            botState: botStateView(game, safeBot),
            turn: turnView(safeGame, safeBot),
            recentDecisions: recentBotDecisions(safeGame, safeBot),
            decisionMemory: botDecisionMemory(safeGame, safeBot),
            board,
            opponents,
            opponentProfilesEnabled: PUBLIC_ACTION_PROFILE_PRODUCTION_ENABLED,
            table: tableSummaryView(safeGame, safeBot, opponents),
            obligations: obligationView(safeGame, safeBot),
            activeEvent: eventView(safeGame, safeBot),
            // Live instrument quotes are player-visible state (economyApi ships the
            // same record to humans); the planner's market appliers require them to
            // project any market candidate at all.
            ...marketContextView(game),
        };
    }
    // Anonymized whole-table brief for the advisor: standings, threats, alliances and the win path, seats only, never stable identifiers.
    // A bankrupt or disconnected seat is out of the game, so it is not a rival: it never counts in the seats, rank, leader gap,
    // threats, alliances or endgame. Its liveness stays on the opponent views, and departed seats are reported apart from the table.
    function tableSummaryView(_game, bot, opponents) {
        const all = opponents || [];
        const live = all.filter(entry => !entry.bankrupt && !entry.disconnected);
        const seats = ['self', ...live.map(entry => entry.seat)];
        const bySeatCash = { self: nonNegative(bot?.cash) };
        live.forEach(entry => { bySeatCash[entry.seat] = nonNegative(entry.cashExactBucket); });
        const myStance = typeof bot?.lastVoteChoice === 'string' ? bot.lastVoteChoice.slice(0, 40) : null;
        const ranked = [...seats].sort((a, b) => bySeatCash[b] - bySeatCash[a]);
        const myRank = Math.max(1, ranked.indexOf('self') + 1);
        return {
            rank: myRank,
            seats: seats.length,
            leaderGap: Math.max(0, bySeatCash[ranked[0]] - bySeatCash.self),
            threats: live.map(entry => ({
                seat: entry.seat,
                nearGroups: entry.nearGroups || [],
                desire: entry.desire || 'drifter',
            })),
            alliances: live
                .filter(entry => entry.stance && myStance && entry.stance === myStance)
                .map(entry => entry.seat),
            endgame: seats.length <= 2,
            outOfPlaySeats: all
                .filter(entry => entry.bankrupt || entry.disconnected)
                .map(entry => entry.seat),
        };
    }
    return { buildBotStrategicContext };
}
