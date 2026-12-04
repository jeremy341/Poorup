// Loopback-only manual/QA bridge. This module is never imported by the main entry. It uses
// Generated from client-ts/dice/legacy-preview.ts. Do not edit directly.
// the existing Socket.IO client (not a second connection), projects only accepted public
// roll fields, and unregisters its own observers on teardown. No gameplay writes.
import { socket as browserSocket } from '../clientSocketAdapter.js';
import { state as browserState } from '../clientState.js';
import { roomIngress } from '../clientRoomProjection.js';
import { playDiceContact, registerDiceCompletionSoundPolicy } from '../clientSfx.js';
import { mountDicePresentation } from './entry.js';
const state = browserState;
const socket = browserSocket;
// JavaScript inference narrows placement/legacyRoot to their defaults, even
// though entry.js accepts a placement callback and the existing view element.
const mountOverlay = mountDicePresentation;
const localHost = () => /^(?:localhost|(?:127(?:\.\d{1,3}){3})|\[::1\]|::1)$/.test(location.hostname);
let mounted = null;
export function mountLocalDicePreview({ replaceHud = false } = {}) {
    if (!localHost())
        throw new Error('The local dice preview is restricted to loopback.');
    if (mounted)
        return mounted;
    const view = document.querySelector('#view-game');
    const mount = document.querySelector('#board-frame');
    if (!socket || !view || !mount)
        throw new Error('Load the normal Poorup client before mounting the dice preview.');
    let legacyResolvedKey = null;
    const currentKey = () => JSON.stringify([state.roomCode, state.serverGameStartedAt, state.diceRollSequence]);
    const overlay = mountOverlay({
        mount, enabled: true, legacyRoot: view, replaceHud,
        placement: () => view.hasAttribute('data-pr-dock') ? 'center' : 'upper',
        canPresent: () => socket.connected && !view.classList.contains('is-hidden') && !state.suppressRoomUpdates,
        soundEnabled: () => state.sound && legacyResolvedKey !== currentKey(),
        onContact: playDiceContact,
    });
    const releaseAudio = registerDiceCompletionSoundPolicy(() => {
        const key = currentKey();
        const last = overlay.inspect().last;
        if (last?.key === key && last.contactSounds > 0)
            return true;
        // No contact actually played: let the original audio handle this result. A lagging
        // GPU frame must not add another impact after the legacy thud was scheduled.
        legacyResolvedKey = key;
        return false;
    });
    const receive = (snapshot) => {
        if (state.roomCode !== snapshot?.room?.roomCode || state.suppressRoomUpdates)
            return;
        overlay.receive(snapshot);
    };
    const disconnect = () => overlay.suspend();
    const visibility = new MutationObserver(() => {
        if (view.classList.contains('is-hidden'))
            overlay.suspend({ baseline: false });
        else
            void overlay.prepare();
    });
    visibility.observe(view, { attributes: true, attributeFilter: ['class'] });
    // If boot already reclaimed a seat before an optional import finished, seed only its
    // watermark. The first subsequent real event should still count as a fresh roll.
    if (state.roomCode && state.gameStarted && state.serverGameStartedAt) {
        overlay.receive({ room: { roomCode: state.roomCode }, game: { started: true,
                startedAt: state.serverGameStartedAt, diceRollSequence: state.diceRollSequence, lastDice: state.dice } }, { canPresent: false });
    }
    const stopReceiving = roomIngress.observeApplied(receive);
    socket.on('disconnect', disconnect);
    mounted = Object.freeze({ ...overlay, dispose() {
            stopReceiving();
            socket.off('disconnect', disconnect);
            visibility.disconnect();
            releaseAudio();
            overlay.dispose();
            mounted = null;
        } });
    return mounted;
}
