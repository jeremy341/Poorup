// Generated from client-ts/design-v2/parlor-player-pieces.ts. Do not edit directly.
import { setBoardPieceAppearance } from '../clientBoardRender.js';
import { avatarHTML } from '../clientSprites.js';
const painted = new WeakMap();
// Before 1fd60f7, tabletop pieces used the player's existing avatar,
// including custom faces, instead of a generic player-coloured pawn.
export function installParlorPlayerPieces() {
    setBoardPieceAppearance((piece, player, index) => {
        const next = JSON.stringify([player.id, player.color, index, player.avatarGrid]);
        if (painted.get(piece) === next)
            return;
        piece.innerHTML = avatarHTML(player, 3, index);
        piece.dataset.parlorPiece = 'classic-avatar';
        painted.set(piece, next);
    });
}
