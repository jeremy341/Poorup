import { DICE_ROLL_MS } from '../gamePresentationTiming.js';
import { createDiceSnapshotTracker } from './identity.js';

import type { DieFace } from './die-geometry.js';
import type { createDiceRenderer, DicePlacement } from './renderer.js';

type Tracker = ReturnType<typeof createDiceSnapshotTracker>;
type Snapshot = Parameters<Tracker['receive']>[0];
type Decision = ReturnType<Tracker['receive']>;
type RollEvent = NonNullable<Decision['event']> & {
  readonly faces: readonly [DieFace, DieFace];
  readonly mode: 'animated' | 'instant';
};

type DiceRenderer = ReturnType<typeof createDiceRenderer>;
type RollAnimation = ReturnType<DiceRenderer['build']>;
type Contact = RollAnimation['contacts'][number];
type RendererStatus = 'deferred' | 'loading' | 'ready' | 'unavailable';
type Phase = 'flight' | 'settled' | 'instant';

interface ActiveRoll {
  readonly event: RollEvent;
  readonly receivedAt: number;
  contactCursor: number;
  animation: RollAnimation | null;
  settled: boolean;
}

interface RollReport {
  id: number;
  key: string;
  faces: DieFace[];
  total: number;
  edge: RollEvent['edge'];
  phase: Phase;
  top: number[] | null;
  frames: number;
  contactSounds: number;
}

interface InspectStage {
  enabled: boolean;
  renderer: RendererStatus;
  visible: boolean;
  presentations: number;
  canvas: [number, number];
  last: RollReport | null;
}

type InspectResult = InspectStage | { enabled: false; renderer: 'disabled' };
type ReceiveResult = Decision | { reason: 'disabled' | 'disposed' | 'style-or-mount-unavailable' }
  | { event: RollEvent; rendered: 'static' | 'webgl2' };
interface ReceiveOptions {
  now?: number;
  canPresent?: boolean;
}

export interface DicePresentationOptions {
  mount?: HTMLElement | null;
  enabled?: boolean;
  placement?: DicePlacement | (() => DicePlacement);
  legacyRoot?: HTMLElement | null;
  replaceHud?: boolean;
  canPresent?: () => boolean;
  soundEnabled?: () => boolean;
  onContact?: (contact: Contact) => boolean | void;
}

export interface DicePresentation {
  prepare(): Promise<RendererStatus | 'disabled'>;
  receive(snapshot: Snapshot, options?: ReceiveOptions): ReceiveResult;
  suspend(options?: { baseline?: boolean }): void;
  dispose(): void;
  inspect(): InspectResult;
}

type DiceWindow = Window & { readonly ResizeObserver?: typeof ResizeObserver };
const STYLES = new WeakMap<Document, Promise<boolean>>();
const PIPS: Readonly<Record<DieFace, readonly number[]>> = Object.freeze({ 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] });
const MAX_CONTACT_LATENESS_MS = 90;
const CLOCK_JITTER_PAD_MS = 95;
const LEGACY_TOTAL_END_MS = DICE_ROLL_MS + 900 + 65;

function loadStyles(doc: Document) {
  const known = STYLES.get(doc);
  if (known) return known;
  const sheet = doc.createElement('link');
  sheet.rel = 'stylesheet';
  sheet.href = new URL('./overlay.css', import.meta.url).href;
  const ready = new Promise<boolean>(resolve => {
    sheet.addEventListener('load', () => resolve(true), { once: true });
    sheet.addEventListener('error', () => { STYLES.delete(doc); sheet.remove(); resolve(false); }, { once: true });
  });
  STYLES.set(doc, ready);
  doc.head.append(sheet);
  return ready;
}

function node<Tag extends keyof HTMLElementTagNameMap>(doc: Document, name: Tag, className: string): HTMLElementTagNameMap[Tag] {
  const element = doc.createElement(name);
  element.className = className;
  return element;
}

function createStage(doc: Document, placement: DicePlacement) {
  const stage = node(doc, 'div', 'poorup-dice-stage');
  stage.dataset.placement = placement;
  stage.hidden = true;
  stage.setAttribute('aria-hidden', 'true'); // The existing game HUD/ARIA total supplies the accessible result.
  const canvas = node(doc, 'canvas', 'poorup-dice-canvas');
  const pair = node(doc, 'div', 'poorup-dice-pair');
  const total = node(doc, 'div', 'poorup-dice-total');
  const label = doc.createElement('span');
  label.textContent = 'Total';
  const value = doc.createElement('strong');
  total.append(label, value);
  stage.append(canvas, pair, total);
  return { stage, canvas, pair, total, value };
}

function renderStaticFaces(doc: Document, pair: HTMLElement, faces: readonly DieFace[]) {
  pair.replaceChildren(...faces.map(face => {
    const die = node(doc, 'span', 'poorup-dice-face');
    for (let site = 0; site < 9; site++) die.append(node(doc, 'i', `poorup-dice-pip${PIPS[face].includes(site) ? ' is-on' : ''}`));
    return die;
  }));
}

const disabledMount = Object.freeze<DicePresentation>({
  prepare: () => Promise.resolve('disabled'), receive: () => ({ reason: 'disabled' }),
  suspend: () => {}, dispose: () => {}, inspect: () => ({ enabled: false, renderer: 'disabled' }),
});

/**
 * Mounts the explicitly opted-in presentation only. Calls subscribe outside this module so the
 * legacy preview and React can consume their existing single socket/store; nothing here ever emits
 * actions, modifies a game snapshot, adds an action lock, or awaits the scene on the game's behalf.
 */
export function mountDicePresentation({
  mount, enabled = false, placement = 'upper', legacyRoot = null, replaceHud = false,
  canPresent = () => true, soundEnabled = () => false, onContact = () => {},
}: DicePresentationOptions = {}): DicePresentation {
  if (!enabled || !mount?.ownerDocument) return disabledMount;
  const mountNode = mount;
  const doc = mountNode.ownerDocument;
  const view = doc.defaultView;
  if (!view) return disabledMount;
  const win: DiceWindow = view;
  const media = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  const resolvePlacement = (): DicePlacement => (typeof placement === 'function' ? placement() : placement) === 'center' ? 'center' : 'upper';
  const { stage, canvas, pair, total, value } = createStage(doc, resolvePlacement());
  const tracker = createDiceSnapshotTracker();
  let disposed = false;
  let status: RendererStatus = 'deferred';
  let styleReady = false;
  let preparation: Promise<RendererStatus> | null = null;
  let renderer: DiceRenderer | null = null;
  let context: WebGL2RenderingContext | null = null;
  let clock: { serverTime: number; localNow: number } | null = null;
  let active: ActiveRoll | null = null;
  let animationFrame: number | null = null;
  let visualTimer: number | null = null;
  let settleTimer: number | null = null;
  let suppressionTimer: number | null = null;
  let presentations = 0;
  let last: RollReport | null = null;
  mountNode.append(stage);
  function applyStyleReadiness(ready: boolean) {
    styleReady = ready;
    // Keep the original HUD until this optional surface loads, including on retry.
    if (!ready) return;
    if (disposed) return;
    if (!replaceHud) return;
    if (!legacyRoot) return;
    legacyRoot.dataset.poorupDiceHud = 'board';
  }
  void loadStyles(doc).then(applyStyleReadiness);
  function isVisible() { return !disposed && !doc.hidden && mountNode.isConnected && mountNode.clientWidth > 0 && mountNode.clientHeight > 0 && canPresent(); }

  function releaseDecoration() {
    if (suppressionTimer !== null) win.clearTimeout(suppressionTimer);
    suppressionTimer = null;
    if (legacyRoot) delete legacyRoot.dataset.poorupDiceDecorated;
  }
  function suppressLegacyVisual(elapsed: number) {
    if (!legacyRoot) return;
    releaseDecoration();
    legacyRoot.dataset.poorupDiceDecorated = 'true';
    // Legacy announcement stays accessible at +800ms. Its old green badge must not flash
    // back after this overlay clears at +1240ms and the pawn starts moving.
    suppressionTimer = win.setTimeout(releaseDecoration, Math.max(0, LEGACY_TOTAL_END_MS - elapsed));
  }
  function cancelDrawing() {
    if (animationFrame !== null) win.cancelAnimationFrame(animationFrame);
    if (settleTimer !== null) win.clearTimeout(settleTimer);
    animationFrame = settleTimer = null;
  }
  function stop({ preserveAnnouncement = false } = {}) {
    cancelDrawing();
    if (visualTimer !== null) win.clearTimeout(visualTimer);
    visualTimer = null;
    active = null;
    stage.hidden = true;
    stage.removeAttribute('data-phase');
    if (!preserveAnnouncement) releaseDecoration();
  }
  function clearAtDeadline() {
    // Hide the backup badge only if the overlay already showed the result.
    stop({ preserveAnnouncement: active?.settled === true });
  }
  function loseRenderer() {
    const current = renderer;
    const gl = context;
    renderer = null;
    context = null;
    status = 'unavailable';
    try {
      if (current) current.dispose();
      else if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { /* a lost context can no longer be deleted by the driver */ }
  }
  function handleContextLost(event: Event) {
    event.preventDefault();
    if (disposed || status === 'unavailable') return;
    loseRenderer();
    if (active && isVisible()) showInstant(active);
  }
  canvas.addEventListener('webglcontextlost', handleContextLost);

  function canPrepareRenderer(stylesReady: boolean) {
    if (!stylesReady) return false;
    if (disposed) return false;
    if (!isVisible()) return false;
    if (media?.matches) return false;
    return status === 'deferred';
  }

  function createRendererContext() {
    try {
      context = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'default' });
    } catch { /* the static paired result does not need a context */ }
    if (!context) { status = 'unavailable'; return false; }
    status = 'loading';
    return true;
  }

  async function loadRenderer() {
    try {
      const { createDiceRenderer } = await import('./renderer.js');
      // Context loss may happen while the lazy import is awaiting resolution.
      if (disposed || status === 'unavailable') return;
      renderer = createDiceRenderer(canvas, context!);
      // Allocate the full-size target while the stage is still hidden, before the first roll.
      renderer.prewarm?.(mountNode.clientWidth, mountNode.clientHeight, win.devicePixelRatio);
      status = 'ready';
    } catch { loseRenderer(); }
  }

  async function prepareAfterStyles(stylesReady: boolean): Promise<RendererStatus> {
    applyStyleReadiness(stylesReady);
    if (!canPrepareRenderer(stylesReady)) return status;
    if (!createRendererContext()) return status;
    await loadRenderer();
    return status;
  }

  function prepare(): Promise<RendererStatus> {
    if (!isVisible()) return Promise.resolve(status);
    if (!preparation) preparation = loadStyles(doc).then(prepareAfterStyles).finally(() => { preparation = null; });
    return preparation;
  }

  function elapsedOf(current: ActiveRoll) { return current.event.elapsedMs + win.performance.now() - current.receivedAt; }
  function showInstant(current: ActiveRoll) {
    cancelDrawing();
    current.animation = null;
    current.settled = true;
    canvas.hidden = true;
    pair.hidden = false;
    total.hidden = false;
    stage.dataset.phase = 'instant';
    renderStaticFaces(doc, pair, current.event.faces);
    // present() establishes last before publishing any active roll.
    last!.phase = 'instant';
    last!.top = [...current.event.faces];
  }
  function emitDueContacts(current: ActiveRoll, elapsed: number) {
    const contacts = current.animation!.contacts;
    while (current.contactCursor < contacts.length && contacts[current.contactCursor]!.atMs <= elapsed) {
      const contact = contacts[current.contactCursor++]!;
      // Do not play catch-up sounds from a hidden buffer, lag spike or delayed first frame.
      if (elapsed - contact.atMs > MAX_CONTACT_LATENESS_MS || !soundEnabled()) continue;
      try { if (onContact({ ...contact }) === true) last!.contactSounds++; } catch { /* sounds must not take down the game or the animation */ }
    }
  }
  function draw(current: ActiveRoll, elapsed: number, playContacts: boolean) {
    const top = renderer!.draw(current.animation!, elapsed, mountNode.clientWidth, mountNode.clientHeight, win.devicePixelRatio);
    last!.frames++;
    if (playContacts) emitDueContacts(current, elapsed);
    if (!top) return;
    if (top[0] !== current.event.faces[0] || top[1] !== current.event.faces[1]) throw new Error('Rendered dice did not settle on the server faces.');
    current.settled = true;
    cancelDrawing();
    last!.top = top;
    last!.phase = 'settled';
    stage.dataset.phase = 'settled';
    total.hidden = false;
  }
  function drawOrShowInstant(current: ActiveRoll, elapsed: number, playContacts: boolean, afterDraw?: () => void) {
    try {
      draw(current, elapsed, playContacts);
      afterDraw?.();
    } catch { loseRenderer(); showInstant(current); }
  }
  function step() {
    animationFrame = null;
    const current = active;
    if (!current || current.settled) return;
    if (!isVisible()) { stop(); return; }
    const elapsed = elapsedOf(current);
    if (elapsed >= current.event.endMs) { clearAtDeadline(); return; }
    if (!renderer || media?.matches) { showInstant(current); return; }
    drawOrShowInstant(current, elapsed, true, () => {
      if (!current.settled) animationFrame = win.requestAnimationFrame(step);
    });
  }

  function finishDrawing() {
    settleTimer = null;
    const current = active;
    if (!current || current.settled) return;
    const elapsed = elapsedOf(current);
    if (!isVisible()) { stop(); return; }
    if (elapsed >= current.event.endMs) { clearAtDeadline(); return; }
    drawOrShowInstant(current, Math.max(DICE_ROLL_MS, elapsed), true);
  }

  function present(event: RollEvent): ReceiveResult {
    stop();
    if (!styleReady || !isVisible()) return { reason: 'style-or-mount-unavailable' };
    presentations++;
    last = { id: event.id, key: event.key, faces: [...event.faces], total: event.total, edge: event.edge, phase: 'flight', top: null, frames: 0, contactSounds: 0 };
    const current: ActiveRoll = active = { event, receivedAt: win.performance.now(), contactCursor: 0, animation: null, settled: false };
    stage.hidden = false;
    stage.dataset.phase = 'flight';
    total.hidden = true;
    pair.hidden = true;
    canvas.hidden = false;
    value.textContent = String(event.total);
    const currentPlacement = stage.dataset.placement = resolvePlacement();
    suppressLegacyVisual(event.elapsedMs);
    visualTimer = win.setTimeout(clearAtDeadline, Math.max(0, event.endMs - event.elapsedMs));
    if (event.mode === 'instant' || !renderer || media?.matches) {
      showInstant(current);
      return { event, rendered: 'static' };
    }
    try {
      current.animation = renderer.build(event, currentPlacement);
      // A late packet never produces new audio for contacts that preceded receipt.
      while (current.animation.contacts[current.contactCursor]?.atMs! <= event.elapsedMs) current.contactCursor++;
      // Leave the socket callback quickly; the first real GPU draw belongs to the next frame.
      animationFrame = win.requestAnimationFrame(step);
      settleTimer = win.setTimeout(finishDrawing, Math.max(0, DICE_ROLL_MS - event.elapsedMs));
    } catch { loseRenderer(); showInstant(current); }
    return { event, rendered: current.animation ? 'webgl2' : 'static' };
  }
  function observedServerTime(serverTime: number | undefined) {
    // Preserve a lower age bound if a delayed packet still carries its old serverTime.
    // Never use the local wall clock (cross-client skew) or move the anchor backward.
    const localNow = win.performance.now();
    const estimate = clock ? clock.serverTime + localNow - clock.localNow : -Infinity;
    if (Number.isSafeInteger(serverTime) && serverTime! > 0) {
      if (serverTime! > estimate) clock = { serverTime: serverTime!, localNow };
      return Math.max(serverTime!, estimate - CLOCK_JITTER_PAD_MS);
    }
    return estimate - CLOCK_JITTER_PAD_MS;
  }
  function receive(snapshot: Snapshot, options: ReceiveOptions = {}): ReceiveResult {
    if (disposed) return { reason: 'disposed' };
    const now = observedServerTime(snapshot?.serverTime);
    const decision = tracker.receive(snapshot, { now: options.now ?? now, canPresent: options.canPresent !== false && isVisible() });
    if (decision.clear) stop();
    void prepare();
    // The tracker validates both 1–6 faces; its detached spread only widens
    // their inferred type to an array at this boundary.
    return decision.event ? present(decision.event as RollEvent) : decision;
  }
  function suspend({ baseline = true } = {}) {
    stop();
    if (baseline) { tracker.reset(); clock = null; }
  }
  function visibilityChanged() { if (isVisible()) void prepare(); else suspend({ baseline: false }); }
  function preferenceChanged() {
    if (!isVisible()) return;
    if (media?.matches && active) showInstant(active);
    else void prepare();
  }
  function refreshSize() {
    if (!isVisible()) { suspend({ baseline: false }); return; }
    if (active?.settled && active.animation && renderer) drawOrShowInstant(active, DICE_ROLL_MS, false);
  }
  function pageHidden() { suspend(); }
  const observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(refreshSize) : null;
  observer?.observe(mountNode);
  doc.addEventListener('visibilitychange', visibilityChanged);
  win.addEventListener('pagehide', pageHidden);
  if (media?.addEventListener) media.addEventListener('change', preferenceChanged);
  else media?.addListener?.(preferenceChanged);

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    if (replaceHud && legacyRoot) delete legacyRoot.dataset.poorupDiceHud;
    observer?.disconnect();
    doc.removeEventListener('visibilitychange', visibilityChanged);
    win.removeEventListener('pagehide', pageHidden);
    if (media?.removeEventListener) media.removeEventListener('change', preferenceChanged);
    else media?.removeListener?.(preferenceChanged);
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    loseRenderer();
    stage.remove();
  }
  function inspect(): InspectStage {
    return {
      enabled: !disposed, renderer: status, visible: !stage.hidden, presentations,
      canvas: [canvas.width, canvas.height],
      last: last ? { ...last, faces: [...last.faces], top: last.top && [...last.top] } : null,
    };
  }
  void prepare();
  return { prepare, receive, suspend, dispose, inspect };
}
