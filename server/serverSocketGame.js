// Compatibility entry for the typed game socket dispatcher. The shared
// handler support remains in its own migration lane.
import { emitResultMessage, makeRoomVerbHandler, reply, roomVerbAck, runRoomEffect } from './socketHandlerSupport.js';
import { registerGameSocketHandlers as registerTypedGameSocketHandlers } from './typed/serverSocketGame.js';
export { GAME_ACTION_CATALOG } from './typed/serverSocketGame.js';

export function registerGameSocketHandlers(on, socket, runtime) {
  return registerTypedGameSocketHandlers(on, socket, runtime, {
    emitResultMessage, makeRoomVerbHandler, reply, roomVerbAck, runRoomEffect,
  });
}
