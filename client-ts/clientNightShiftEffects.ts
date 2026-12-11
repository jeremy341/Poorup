// Night Shift hit feedback: crash and smoke animations, impact bursts and the
// Home helicopter effects. DOM work only; run state stays in clientNightShift.js.
import { REDUCED_MOTION } from "./clientDom.js";
import { PATROL_ART, effectDimensions, effectSrc, isAircraftTargetKind } from "./clientNightShiftArt.js";
import type { PatrolHit, PatrolHitInput } from "./clientNightShiftTypes.js";

type HomeEffectKind = "home-impact" | "home-smoke";
interface HomeEffectArt {
  readonly src: string;
  readonly size: readonly [width: number, height: number];
  readonly topOffset: number;
}
const HOME_EFFECT_ART: Record<HomeEffectKind, HomeEffectArt> = {
  "home-impact": { src: `${PATROL_ART}impact-8-frames.svg`, size: [64, 64], topOffset: 0 },
  "home-smoke": { src: `${PATROL_ART}smoke-6-frames.svg`, size: [80, 64], topOffset: 2 },
};
const nightEffectsElement = () => document.querySelector<HTMLElement>("#night-effects");

export function resetNightHomeEffects(effects: HTMLElement | null) {
  effects?.querySelectorAll(".night-shift-dynamic").forEach((effect) => effect.remove());
  effects?.querySelectorAll<HTMLElement>("[data-night-home-effect]").forEach((effect) => {
    effect.classList.remove("is-burst");
    effect.style.removeProperty("left");
    effect.style.removeProperty("top");
  });
}

function homeEffectElement(effects: HTMLElement, kind: HomeEffectKind, { src, size }: HomeEffectArt) {
  const existing = effects.querySelector<HTMLElement>(`[data-night-home-effect="${kind}"]`);
  if (existing) return existing;
  const effect = document.createElement("span");
  const [width, height] = size;
  effect.className = `night-shift-effect night-shift-${kind}`;
  effect.dataset.nightHomeEffect = kind;
  effect.style.width = `${width}px`;
  effect.style.height = `${height}px`;
  effect.innerHTML = `<img src="${src}" alt="" width="${width}" height="${height}">`;
  effects.appendChild(effect);
  return effect;
}

function placeHomeEffect(effects: HTMLElement, effect: HTMLElement, point: PatrolHit["point"], art: HomeEffectArt) {
  const [width, height] = art.size;
  const maxX = Math.max(width / 2, effects.clientWidth - width / 2);
  const maxY = Math.max(height / 2, effects.clientHeight - height / 2);
  const visibleX = Math.max(width / 2, Math.min(maxX, point.x));
  const visibleY = Math.max(height / 2, Math.min(maxY, point.y));
  effect.style.left = `${Math.round(visibleX - width / 2)}px`;
  effect.style.top = `${Math.round(visibleY - height / 2 + art.topOffset)}px`;
}

function triggerNightShiftHomeEffect(effects: HTMLElement, point: PatrolHit["point"], kind: HomeEffectKind) {
  const art = HOME_EFFECT_ART[kind];
  const effect = homeEffectElement(effects, kind, art);
  placeHomeEffect(effects, effect, point, art);
  effect.classList.remove("is-burst");
  // Match Home exactly: reset the class, force layout, then restart it.
  void effect.offsetWidth;
  effect.classList.add("is-burst");
}

function spawnNightShiftEffect(x: number, y: number, kind = "impact") {
  const effects = nightEffectsElement();
  if (!effects) return;
  const effect = document.createElement("span");
  const aircraft = isAircraftTargetKind(kind);
  effect.className = `night-shift-effect night-shift-dynamic ${aircraft ? "night-shift-aircraft-burst" : "is-burst"}`;
  const [width, height] = effectDimensions(kind, aircraft);
  effect.style.width = `${width}px`;
  effect.style.height = `${height}px`;
  effect.style.left = `${Math.round(x - width / 2)}px`;
  effect.style.top = `${Math.round(y - height / 2)}px`;
  effect.innerHTML = `<img src="${effectSrc(kind)}" alt="" width="${width}" height="${height}">`;
  effects.appendChild(effect);
  setTimeout(() => effect.remove(), aircraft ? 900 : 720);
}

function hitPoint(rect: DOMRect, event: PatrolHitInput, area: DOMRect) {
  const pointerX = Number(event?.clientX) > 0 ? Number(event?.clientX) : rect.left + rect.width / 2;
  const pointerY = Number(event?.clientY) > 0 ? Number(event?.clientY) : rect.top + rect.height / 2;
  return { x: pointerX - area.left, y: pointerY - area.top };
}

function crashTransform(kind: string, direction: number) {
  if (direction !== -1) return "";
  return isAircraftTargetKind(kind) ? "scaleX(-1)" : "";
}

function animateNonHelicopterCrash(target: HTMLButtonElement, hitX: number, hitY: number, kind: string) {
  if (REDUCED_MOTION) {
    target.style.opacity = "0";
    spawnNightShiftEffect(hitX, hitY, kind);
    setTimeout(() => target.remove(), 160);
    return;
  }
  target.animate([
    { transform: "translate3d(0, 0, 0) scale(0.96)", opacity: 0.9 },
    { transform: `translate3d(0, -8px, 0) scale(1.04)`, opacity: 0.95 },
    { transform: "translate3d(0, 0, 0) scale(1.02)", opacity: 0 },
  ], { duration: 360, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "forwards" });
  setTimeout(() => {
    if (!target.isConnected) return;
    spawnNightShiftEffect(hitX, hitY, kind);
    target.remove();
  }, 280);
}

function crashHelicopter(target: HTMLButtonElement, point: PatrolHit["point"]) {
  target.remove();
  const effects = nightEffectsElement();
  if (!effects) return;
  // Match Home's compact flash and stepped smoke trail at the shot.
  triggerNightShiftHomeEffect(effects, point, "home-impact");
  triggerNightShiftHomeEffect(effects, { x: point.x, y: point.y + 8 }, "home-smoke");
}

interface HitPointScale {
  readonly base: number;
  readonly perWave: number;
}

const DEFAULT_HIT_POINTS: HitPointScale = { base: 50, perWave: 5 };
const HIT_POINTS: ReadonlyMap<string, HitPointScale> = new Map([
  ["helicopter", { base: 100, perWave: 25 }],
  ["drone", { base: 75, perWave: 10 }],
  ["airplane", { base: 180, perWave: 20 }],
]);

export function hitPoints(kind: string, wave: number) {
  const { base, perWave } = HIT_POINTS.get(kind) ?? DEFAULT_HIT_POINTS;
  return base + wave * perWave;
}

function pinCrashPosition(target: HTMLButtonElement, rect: DOMRect) {
  const layer = target.parentElement?.getBoundingClientRect();
  if (!layer) return;
  target.style.left = `${rect.left - layer.left}px`;
  target.style.top = `${rect.top - layer.top}px`;
  target.style.right = "auto";
}

function crashWreck(target: HTMLButtonElement, kind: string) {
  target.classList.add("is-popping");
  const direction = target.dataset.direction === "left" ? -1 : 1;
  const crashArt = target.querySelector("img");
  if (crashArt) crashArt.style.transform = crashTransform(kind, direction);
}

export function measureHit(target: HTMLButtonElement, event: PatrolHitInput): PatrolHit | null {
  const rect = target.getBoundingClientRect();
  const area = document.querySelector("#night-shift")?.getBoundingClientRect();
  if (!area) return null;
  return { rect, point: hitPoint(rect, event, area) };
}

export function playTargetCrash(target: HTMLButtonElement, { rect, point }: PatrolHit) {
  const kind = target.dataset.kind || "helicopter";
  if (kind !== "helicopter") pinCrashPosition(target, rect);
  target.classList.remove("is-flight");
  if (kind === "helicopter") {
    crashHelicopter(target, point);
    return;
  }
  crashWreck(target, kind);
  animateNonHelicopterCrash(target, point.x, point.y, kind);
}
