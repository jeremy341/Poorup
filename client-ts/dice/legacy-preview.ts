// Loopback-only manual/QA bridge. This module is never imported by the main entry. It uses
// the existing Socket.IO client (not a second connection), projects only accepted public
// roll fields, and unregisters its own observers on teardown. No gameplay writes.
import { socket as browserSocket } from '../clientSocketAdapter.js';
import { state as browserState } from '../clientState.js';
import { roomIngress } from '../clientRoomProjection.js';
import { playDiceContact, registerDiceCompletionSoundPolicy } from '../clientSfx.js';
import { mountDicePresentation } from './entry.js';
import type { createDiceSnapshotTracker } from './identity.js';
import type { DicePlacement } from './renderer.js';
import type { ClientState } from '../../client-entry/clientState.js';
import type { socket as TypedSocket } from '../../client-entry/clientSocketAdapter.js';

type Tracker = ReturnType<typeof createDiceSnapshotTracker>;
type Snapshot = Parameters<Tracker['receive']>[0];
type Decision = ReturnType<Tracker['receive']>;
type RollEvent = NonNullable<Decision['event']>;
type Contact = { readonly die: number; readonly contact: number; readonly gain: number; readonly atMs: number };

interface OverlayOptions {
  mount: HTMLElement;
  enabled: boolean;
  legacyRoot: HTMLElement;
  replaceHud: boolean;
  placement: () => DicePlacement;
  canPresent: () => boolean;
  soundEnabled: () => boolean;
  onContact: (contact: Contact) => boolean;
}

type OverlayStatus = 'disabled' | 'deferred' | 'loading' | 'ready' | 'unavailable';
type VisiblePhase = 'flight' | 'settled' | 'instant';
export interface MountedDicePreview {
  prepare(): Promise<OverlayStatus>;
  receive(snapshot: Snapshot, options?: { now?: number; canPresent?: boolean }): Decision
    | { reason: 'disabled' | 'disposed' | 'style-or-mount-unavailable' }
    | { event: RollEvent; rendered: 'static' | 'webgl2' };
  suspend(options?: { baseline?: boolean }): void;
  dispose(): void;
  inspect(): {
    enabled: boolean;
    renderer: OverlayStatus;
    visible?: boolean;
    presentations?: number;
    canvas?: [number, number];
    last?: null | {
      id: number;
      key: string;
      faces: number[];
      total: number;
      edge: RollEvent['edge'];
      phase: VisiblePhase;
      top: number[] | null;
      frames: number;
      contactSounds: number;
    };
  };
}

// The emitted state/socket are the original shared objects, and the optional
// mount still lives in entry.js. Describe only this bridge's side of those seams.
type PreviewState = Pick<ClientState, 'roomCode' | 'serverGameStartedAt' | 'diceRollSequence' |
  'dice' | 'sound' | 'gameStarted' | 'suppressRoomUpdates'>;
type PreviewSocket = Pick<NonNullable<typeof TypedSocket>, 'connected' | 'on' | 'off'>;
const state: PreviewState = browserState;
const socket = browserSocket as PreviewSocket | null;
// JavaScript inference narrows placement/legacyRoot to their defaults, even
// though entry.js accepts a placement callback and the existing view element.
const mountOverlay = mountDicePresentation as unknown as (options: OverlayOptions) => MountedDicePreview;

const localHost = () => /^(?:localhost|(?:127(?:\.\d{1,3}){3})|\[::1\]|::1)$/.test(location.hostname);
let mounted: Readonly<MountedDicePreview> | null = null;
export function mountLocalDicePreview({ replaceHud = false }: { replaceHud?: boolean } = {}): Readonly<MountedDicePreview> {
  if (!localHost()) throw new Error('The local dice preview is restricted to loopback.');
  if (mounted) return mounted;
  const view = document.querySelector<HTMLElement>('#view-game');
  const mount = document.querySelector<HTMLElement>('#board-frame');
  if (!socket || !view || !mount) throw new Error('Load the normal Poorup client before mounting the dice preview.');
  let legacyResolvedKey: string | null = null;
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
    if (last?.key === key && last.contactSounds > 0) return true;
    // No contact actually played: let the original audio handle this result. A lagging
    // GPU frame must not add another impact after the legacy thud was scheduled.
    legacyResolvedKey = key;
    return false;
  });
  const receive = (snapshot: Snapshot) => {
    if (state.roomCode !== snapshot?.room?.roomCode || state.suppressRoomUpdates) return;
    overlay.receive(snapshot);
  };
  const disconnect = () => overlay.suspend();
  const visibility = new MutationObserver(() => {
    if (view.classList.contains('is-hidden')) overlay.suspend({ baseline: false });
    else void overlay.prepare();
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
