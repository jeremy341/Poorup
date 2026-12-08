const BOT_TURN_DELAY_MS = 300;
const BOT_AUCTION_DELAY_MS = 450;
// Prefer the whole shared roll timeline; the positional fallback supports
// legacy/simulation callers that do not carry presentation metadata.
export { BOT_MOVEMENT_STEP_MS } from '../../public/gamePresentationTiming.js';
import { BOT_MOVEMENT_STEP_MS, presentationRemainingMs, walkDurationMs } from '../../public/gamePresentationTiming.js';
const BOT_MOVEMENT_MAX_STEPS = 12;

type PositionKey = string | number | undefined;
type PositionedSeat = { id?: PositionKey; position?: unknown };
type BotMovementGame = {
  presentation?: unknown;
  players?: readonly (PositionedSeat | null | undefined)[] | null;
  tiles?: readonly unknown[] | null;
};

function boundedForwardWalk(from: number, to: number, boardSize: number) {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return 0;
  const steps = ((to - from) % boardSize + boardSize) % boardSize;
  return steps > 0 && steps <= BOT_MOVEMENT_MAX_STEPS ? steps : 0;
}

function longestLegacyWalk(
  previousPositions: ReadonlyMap<PositionKey, unknown>,
  players: readonly (PositionedSeat | null | undefined)[],
  boardSize: number,
) {
  let longestWalk = 0;
  for (const player of players) {
    if (!previousPositions.has(player?.id)) continue;
    const from = Number(previousPositions.get(player!.id));
    const to = Number(player?.position);
    const steps = boundedForwardWalk(from, to, boardSize);
    if (steps > 0) longestWalk = Math.max(longestWalk, steps);
  }
  return longestWalk;
}

export function botMovementSettleDelayMs(
  previousPositions: ReadonlyMap<PositionKey, unknown> | null | undefined,
  game: BotMovementGame | null | undefined,
  now = Date.now(),
) {
  if (game?.presentation) return presentationRemainingMs(game, now);
  const players = game?.players;
  const boardSize = Array.isArray(game?.tiles) ? game.tiles.length : 0;
  if (!(previousPositions instanceof Map) || !Array.isArray(players) || boardSize < 1) return 0;
  return walkDurationMs(longestLegacyWalk(previousPositions, players, boardSize), BOT_MOVEMENT_STEP_MS);
}

export function scheduleBotTimer<Handle>(
  setTimeoutFn: (callback: () => void, delay: number) => Handle,
  callback: () => void,
  kind: unknown = 'turn',
  minimumDelayMs: unknown = 0,
): Handle {
  const delay = Math.max(
    kind === 'auction' ? BOT_AUCTION_DELAY_MS : BOT_TURN_DELAY_MS,
    Number.isFinite(Number(minimumDelayMs)) ? Math.max(0, Math.floor(Number(minimumDelayMs))) : 0
  );
  return setTimeoutFn(callback, delay);
}
