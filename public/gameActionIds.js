// Generated from client-entry/gameActionIds.ts. Run npm run build:shared-browser.
// The retry ID is transport metadata, separate from a game's existing
// command-specific requestId. Presence pings are not accepted game actions.
const UNTRACKED = new Set(['get-bank-loan-offer', 'get-economy-snapshot', 'player-presence']);
const ACCOUNT_WRITE_EVENTS = new Set(['start-game']);
export function isDurableGameEvent(event, registeredGameEvents) {
    return ACCOUNT_WRITE_EVENTS.has(event) || (registeredGameEvents.has(event) && !UNTRACKED.has(event));
}
// The browser only sends an ID on these state-changing commands. A queued
// Socket.IO packet keeps the same ID, as do existing intents with a requestId.
export const CLIENT_DURABLE_GAME_EVENTS = new Set([
    'start-game', 'roll-dice', 'purchase-property', 'decline-property', 'auction-bid', 'end-turn',
    'upgrade-bank-account', 'fly-to-airport', 'set-airport-fees', 'manage-property',
    'propose-trade', 'counter-trade', 'adjust-trade', 'cancel-trade', 'respond-trade',
    'propose-player-contract', 'counter-player-contract', 'adjust-player-contract', 'respond-player-contract',
    'repay-player-contract', 'cancel-player-contract', 'propose-equity-share-transfer',
    'pay-jail-fine', 'use-jail-free', 'use-item', 'sell-item', 'take-bank-loan', 'repay-bank-loan',
    'market-order', 'open-margin', 'reduce-margin', 'open-short', 'cover-short',
    'settle-short-default', 'open-option', 'exercise-option', 'close-position', 'place-casino-bet',
    'request-sponsored-purchase', 'contribute-sponsored-purchase', 'withdraw-sponsored-purchase',
    'accept-sponsored-purchase', 'decline-sponsored-purchase', 'vote-global-event', 'declare-bankruptcy',
    'room-votekick-start', 'room-votekick-cast'
]);
