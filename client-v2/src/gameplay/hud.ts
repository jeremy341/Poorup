import { isLocalTurn } from './turnState.js';
import { DICE_FACE_TICK_MS, DIE_PIPS, hudActionView, isDiePip, localHudPlayer, nextRollingFace, normalizeDieFace } from './hudView.js';
import type { HudActionsModel, HudActionView, HudControls, HudDiceModel, HudPlayer, HudState } from './hudView.js';

interface HudRuntime {
  readonly document: Document;
  readonly window: Pick<Window, 'setTimeout' | 'clearTimeout' | 'setInterval' | 'clearInterval' | 'matchMedia'>;
  readonly state: HudState;
  storage(): Pick<Storage, 'getItem' | 'setItem'>;
  reducedMotion(): boolean;
  hasReactActions(): boolean;
  renderDice(target: Element | null, model: HudDiceModel): boolean;
  renderActions(target: Element, model: HudActionsModel): boolean;
  hydrateSprites(target: Element): void;
  setHtml(target: Element | null, value: string): void;
  setText(target: Element | null, value: string): void;
}

// Cash feedback is view-local. A first paint, seat change or exit never animates.
const CASH_TWEEN_MS = 300;
const CASH_TWEEN_STEPS = 6;
const CASH_FLASH_MS = 340;
const CASH_CHIP_MS = 1_100;
const MAX_CASH_CHIPS = 3;
const COACH_SEEN_KEY = 'poorup-coach-seen-v1';
const GOLD = '#cfa75f';
const BLANK_DICE_HTML = '<div class="die-blank" role="img" aria-label="Die: not rolled yet">-</div>'.repeat(2);
const formatCash = (value: number) => `$${Number(value).toLocaleString()}`;

function dieHTML(value: number | undefined, rolling: boolean): string {
  const face = normalizeDieFace(value);
  let cells = '';
  for (let i = 0; i < 9; i++) cells += `<span class="${isDiePip(DIE_PIPS[face], i) ? 'on' : ''}"></span>`;
  return `<div class="die${rolling ? ' dice-rolling' : ''}" role="img" aria-label="${rolling ? 'Die: rolling' : `Die: ${face}`}">${cells}</div>`;
}

interface CashEffect {
  owner: string | null;
  shown: number;
  target: number;
  tweenTimer: number | undefined;
  flashTimer: number | undefined;
}

interface HudSummaryNodes {
  readonly heading: HTMLElement | null;
  readonly name: HTMLElement | null;
  readonly wallet: HTMLButtonElement | null;
}

function tableHeadingView(current: HudPlayer | null, waiting: boolean) {
  if (waiting) return { title: 'Waiting For Game', announcement: 'Waiting for game', name: 'Stand By', color: GOLD };
  const name = current?.name;
  return {
    title: 'Current Turn',
    announcement: `Current turn: ${name || 'Syncing'}`,
    name: name || 'Syncing…',
    color: current?.textColor || GOLD,
  };
}

export function createHudRenderer(runtime: HudRuntime) {
  const { document, window, state, setText, setHtml } = runtime;
  const get = <E extends HTMLElement = HTMLElement>(id: string) => document.querySelector<E>(`#${id}`);
  const button = (id: string) => get<HTMLButtonElement>(id);
  const cashFx: CashEffect = {
    owner: null, shown: 0, target: 0, tweenTimer: undefined, flashTimer: undefined,
  };
  let diceFaceTimer: number | undefined;
  let rollingFaces: [number, number] = [1, 1];
  let coachSeenThisPage = false;
  let coachOffered = false;
  let hudControls: HudControls | null = null;
  let hudSound: (name: 'cash' | 'spend') => void = () => {};

  function stopCashTween(): void {
    window.clearInterval(cashFx.tweenTimer);
    cashFx.tweenTimer = undefined;
  }

  function resetCashFx({ owner, value }: ReturnType<typeof cashDisplay>): void {
    stopCashTween();
    cashFx.owner = owner;
    cashFx.shown = value;
    cashFx.target = value;
  }

  function startCashTween(el: HTMLElement, from: number): void {
    stopCashTween();
    let step = 0;
    cashFx.tweenTimer = window.setInterval(() => {
      step += 1;
      const done = step >= CASH_TWEEN_STEPS;
      cashFx.shown = done ? cashFx.target : Math.round(from + ((cashFx.target - from) * step) / CASH_TWEEN_STEPS);
      setText(el, formatCash(cashFx.shown));
      if (done) stopCashTween();
    }, CASH_TWEEN_MS / CASH_TWEEN_STEPS);
  }

  function flashCash(el: HTMLElement, delta: number): void {
    window.clearTimeout(cashFx.flashTimer);
    el.classList.remove('is-cash-up', 'is-cash-down');
    void el.offsetWidth;
    el.classList.add(delta > 0 ? 'is-cash-up' : 'is-cash-down');
    cashFx.flashTimer = window.setTimeout(() => el.classList.remove('is-cash-up', 'is-cash-down'), CASH_FLASH_MS);
  }

  function floatCashChip(delta: number): void {
    const host = get('hud-cash-action');
    if (!host) return;
    const chip = document.createElement('span');
    chip.className = `cash-chip${delta < 0 ? ' is-loss' : ''}`;
    chip.setAttribute('aria-hidden', 'true');
    chip.textContent = `${delta > 0 ? '+' : '-'}$${Math.abs(delta).toLocaleString()}`;
    host.append(chip);
    const chips = host.querySelectorAll('.cash-chip');
    for (let i = 0; i < chips.length - MAX_CASH_CHIPS; i++) chips[i]?.remove();
    chip.addEventListener('animationend', () => chip.remove());
    window.setTimeout(() => chip.remove(), CASH_CHIP_MS);
  }

  function cashDisplay(me: HudPlayer | null) {
    if (!me) return { owner: null, value: 0 };
    return { owner: me.id ?? null, value: Number(me.visualCash ?? me.cash ?? 0) };
  }

  function renderHudCash(me: HudPlayer | null, waiting: boolean): void {
    const el = get('hud-cash');
    if (!el) return;
    const { owner, value } = cashDisplay(waiting ? null : me);
    if (owner === null || owner !== cashFx.owner) {
      resetCashFx({ owner, value });
      setText(el, formatCash(value));
      return;
    }
    if (value === cashFx.target) {
      if (cashFx.tweenTimer === undefined) setText(el, formatCash(value));
      return;
    }
    const delta = value - cashFx.target;
    cashFx.target = value;
    hudSound(delta > 0 ? 'cash' : 'spend');
    if (runtime.reducedMotion()) {
      resetCashFx({ owner, value });
      setText(el, formatCash(value));
      return;
    }
    flashCash(el, delta);
    floatCashChip(delta);
    startCashTween(el, cashFx.shown);
  }

  function stopDiceFaceCycle(): void {
    window.clearInterval(diceFaceTimer);
    diceFaceTimer = undefined;
  }

  function paintRollingFaces(): void {
    const dice = get('hud-dice')?.querySelectorAll('.die');
    if (dice?.length !== 2) return;
    rollingFaces = [nextRollingFace(rollingFaces[0]), nextRollingFace(rollingFaces[1])];
    dice.forEach((die, index) => {
      const pips = DIE_PIPS[normalizeDieFace(rollingFaces[index])];
      die.querySelectorAll('span').forEach((cell, i) => cell.classList.toggle('on', isDiePip(pips, i)));
    });
  }

  function renderHudDice(waiting: boolean): void {
    const container = get('hud-dice');
    const animateFaces = !waiting && state.rolling && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const faces = [normalizeDieFace(state.dice[0]), normalizeDieFace(state.dice[1])] as const;
    if (runtime.renderDice(container, { faces, pips:DIE_PIPS, waiting, animateFaces })) return;
    if (waiting || !animateFaces) {
      stopDiceFaceCycle();
      setHtml(container, waiting ? BLANK_DICE_HTML : dieHTML(faces[0], false) + dieHTML(faces[1], false));
      return;
    }
    if (!container) return;
    if (diceFaceTimer === undefined || container.querySelectorAll('.die.dice-rolling').length !== 2) {
      stopDiceFaceCycle();
      rollingFaces = [1, 1];
      container.innerHTML = dieHTML(1, true) + dieHTML(1, true);
      paintRollingFaces();
      diceFaceTimer = window.setInterval(paintRollingFaces, DICE_FACE_TICK_MS);
    }
  }

  function renderLegacyActions(view: HudActionView): void {
    const roll = button('roll-btn');
    if (roll) roll.disabled = view.primary.disabled;
    setText(get('roll-label'), view.primary.label);
    for (const [id, visible] of [
      ['pay-jail-fine', view.jailFine], ['use-jail-free', view.jailCard], ['open-flight-desk', view.flight],
    ] as const) {
      const control = button(id);
      if (!control) continue;
      control.classList.toggle('is-hidden', !visible);
      control.disabled = view.otherDisabled;
    }
  }

  function actionMount(host: HTMLElement) {
    let mount = get('react-hud-actions');
    const rebuilding = !mount;
    let rollWasHidden = false;
    if (!mount) {
      const originalRoll = button('roll-btn');
      if (!originalRoll) return null;
      mount = document.createElement('div');
      mount.id = 'react-hud-actions';
      mount.style.display = 'contents';
      rollWasHidden = originalRoll.hidden !== false;
      host.querySelector('.hud-jail-actions')?.remove();
      originalRoll.remove();
      host.append(mount);
    }
    return { mount, rollWasHidden, rebuilding };
  }

  function renderReactActions(view: HudActionView): boolean {
    if (!runtime.hasReactActions() || !hudControls) return false;
    const host = get('hud-primary-actions');
    if (!host) return false;
    const target = actionMount(host);
    if (!target) return false;
    const { mount, rollWasHidden, rebuilding } = target;
    const rendered = runtime.renderActions(mount, { ...view, ...hudControls });
    // The acquisition UI independently hides/restores this control. It never
    // owns the text, actual click handler or disabled state.
    if (rendered && rebuilding) {
      const roll = button('roll-btn');
      if (roll) roll.hidden = rollWasHidden;
      runtime.hydrateSprites(mount);
    }
    return rendered;
  }

  function coachAlreadySeen(): boolean {
    if (coachSeenThisPage) return true;
    try { return runtime.storage().getItem(COACH_SEEN_KEY) === '1'; } catch { return false; }
  }

  function retireTurnCoach(): void {
    coachSeenThisPage = true;
    try { runtime.storage().setItem(COACH_SEEN_KEY, '1'); } catch { /* The page flag still holds. */ }
  }

  function setCoachVisible(coach: HTMLElement, visible: boolean): void {
    if (coach.hidden !== !visible) coach.hidden = !visible;
  }

  // This tip never steals focus. It retires after dismissal or the first turn.
  function renderTurnCoach(): void {
    const coach = get('turn-coach');
    if (!coach) return;
    if (coachAlreadySeen() || state.phase !== 'playing') {
      setCoachVisible(coach, false);
      return;
    }
    if (isLocalTurn(state) && (coachOffered || state.turnStage === 'roll')) {
      coachOffered = true;
      setCoachVisible(coach, true);
      return;
    }
    if (coachOffered) retireTurnCoach();
    setCoachVisible(coach, false);
  }

  function dismissTurnCoach(): void {
    retireTurnCoach();
    const coach = get('turn-coach');
    if (!coach) return;
    const hadFocus = coach.contains(document.activeElement);
    setCoachVisible(coach, false);
    const rollBtn = button('roll-btn');
    if (hadFocus && rollBtn && !rollBtn.disabled) rollBtn.focus({ preventScroll:true });
  }

  function renderLobbySummary({ heading, name, wallet }: HudSummaryNodes): void {
    setText(heading, 'In Lobby');
    heading?.removeAttribute('aria-label');
    setText(name, 'Configure');
    if (name) name.style.color = GOLD;
    resetCashFx({ owner: null, value: 0 });
    setText(get('hud-cash'), formatCash(state.settings.startingCash));
    if (wallet) wallet.disabled = true;
    setText(get('hud-pool'), '$0');
  }

  function renderTableSummary({ heading, name, wallet }: HudSummaryNodes, current: HudPlayer | null, waiting: boolean): void {
    const me = localHudPlayer(state);
    const view = tableHeadingView(current, waiting);
    setText(heading, view.title);
    heading?.setAttribute('aria-label', view.announcement);
    setText(name, view.name);
    if (name) name.style.color = view.color;
    renderHudCash(me, waiting);
    if (wallet) {
      wallet.disabled = waiting || !me;
      wallet.setAttribute('aria-label', me ? `Open ${me.name}'s wallet and items` : 'Open wallet and items');
    }
    setText(get('hud-pool'), `$${waiting ? 0 : state.pool}`);
  }

  function renderHud(): void {
    const waiting = state.phase !== 'playing';
    const current = state.players[state.turnIndex] ?? null;
    const summary = { heading: get('hud-turn-label'), name: get('hud-name'), wallet: button('hud-cash-action') };
    const actions = hudActionView(state, current);

    renderTurnCoach();
    if (state.phase === 'lobby') renderLobbySummary(summary);
    else renderTableSummary(summary, current, waiting);

    renderHudDice(waiting);
    if (!renderReactActions(actions)) renderLegacyActions(actions);
  }

  return {
    renderHud, dismissTurnCoach,
    configureHudControls(controls: HudControls | null) { hudControls = controls; },
    configureHudSound(playSound: ((name: 'cash' | 'spend') => void) | null) {
      hudSound = typeof playSound === 'function' ? playSound : () => {};
    },
  };
}
