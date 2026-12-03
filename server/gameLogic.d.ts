export const AUCTION_DURATION_MS: number;

import type { RoomGame } from './typed-src/rooms.js';
import type { GameState as GameStateCore } from './typed-src/gameState.js';
export const GameState: new (...args: ConstructorParameters<typeof GameStateCore>) => RoomGame & GameStateCore;
