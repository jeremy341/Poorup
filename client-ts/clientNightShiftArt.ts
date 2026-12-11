import type { PatrolDirection, PatrolTargetKind } from "./clientNightShiftTypes.js";

// Night Shift sprite, layout and wave-banner helpers. Most of these are pure
// functions of their arguments, so the arcade loop in clientNightShift.js can
// stay focused on timing and state. The art root keeps every sprite path grouped.
export const PATROL_ART = "/assets/parlor-patrol/";

interface TargetArt {
  readonly src: string;
  readonly size: readonly [width: number, height: number];
  readonly leftSrc?: string;
}

const TARGET_ART: Record<PatrolTargetKind, TargetArt> = {
  helicopter: {
    src: `${PATROL_ART}helicopter-16-frames.svg`,
    leftSrc: `${PATROL_ART}helicopter-left-16-frames.svg`,
    size: [128, 64],
  },
  drone: { src: `${PATROL_ART}drone-8-frames.svg`, size: [96, 64] },
  beacon: { src: `${PATROL_ART}beacon-6-frames.svg`, size: [48, 48] },
  airplane: { src: `${PATROL_ART}airplane-10-frames.svg`, size: [112, 64] },
};

interface ImpactArt {
  readonly src: string;
  readonly size: readonly [width: number, height: number];
  readonly variant: "aircraft" | "impact";
}

const DEFAULT_IMPACT_ART: ImpactArt = { src: `${PATROL_ART}impact-8-frames.svg`, size: [64, 64], variant: "impact" };
const AIRCRAFT_IMPACT_ART: ReadonlyMap<string, ImpactArt> = new Map([
  ["airplane", { src: `${PATROL_ART}airplane-explosion-10-frames.svg`, size: [128, 112], variant: "aircraft" }],
  ["drone", { src: `${PATROL_ART}drone-explosion-10-frames.svg`, size: [112, 112], variant: "aircraft" }],
]);

export function resolveImpactArt(kind: string): ImpactArt {
  return AIRCRAFT_IMPACT_ART.get(kind) ?? DEFAULT_IMPACT_ART;
}

function resolveTargetArt(kind: PatrolTargetKind): TargetArt {
  return Object.hasOwn(TARGET_ART, kind) ? TARGET_ART[kind] : TARGET_ART.helicopter;
}

interface TargetPlacement {
  readonly kind: PatrolTargetKind;
  readonly lane: number;
  readonly direction: PatrolDirection;
}

export function configureTargetPlacement(target: HTMLButtonElement, { kind, lane, direction }: TargetPlacement) {
  if (kind === "airplane" || kind === "beacon") {
    target.className = `night-target night-target-drop night-target-${kind} is-flight`;
    target.style.setProperty("--night-drop-left", `${[18, 32, 48, 64, 78][Math.floor(Math.random() * 5)]}%`);
  } else {
    target.className = `night-target night-target-${direction} night-target-${kind} is-flight`;
    target.style.top = `${lane}%`;
  }
}

export function paintTargetArt(target: HTMLButtonElement, kind: PatrolTargetKind, direction: PatrolDirection) {
  const art = resolveTargetArt(kind);
  const src = direction === "left" ? art.leftSrc ?? art.src : art.src;
  const { size } = art;
  target.style.width = `${size[0]}px`;
  target.style.height = `${size[1]}px`;
  target.innerHTML = `<img src="${src}" alt="" width="${size[0]}" height="${size[1]}">`;
  if (kind === "airplane" && direction === "left") target.querySelector("img")?.style.setProperty("transform", "scaleX(-1)");
}

function pickWaveTargetKind(wave: number, roll: number): PatrolTargetKind {
  if (wave >= 4 && roll < 0.12) return "airplane";
  if (wave >= 3 && roll < 0.24) return "beacon";
  if (wave >= 2 && roll < 0.44) return "drone";
  return "helicopter";
}

export function pickTargetKind(wave: number, spawnNumber: number, roll: number): PatrolTargetKind {
  if (wave !== 1) return pickWaveTargetKind(wave, roll);
  if (spawnNumber === 2) return "drone";
  return pickWaveTargetKind(wave, roll);
}

export function pickTargetDuration(kind: PatrolTargetKind, wave: number) {
  if (kind === "airplane") return Math.max(2800, 5000 - wave * 180);
  if (kind === "drone") return Math.max(3400, 5900 - wave * 220);
  return Math.max(4200, 7600 - wave * 260);
}

export function waveSpawnInterval(wave: number) {
  if (wave === 1) return 3000;
  return Math.max(850, 5000 - wave * 220);
}

export function pulseWaveBanner(text: string) {
  const banner = document.querySelector<HTMLElement>("#night-wave-banner");
  if (!banner) return;
  banner.textContent = text;
  banner.classList.remove("is-announcing");
  void banner.offsetWidth;
  banner.classList.add("is-announcing");
}
