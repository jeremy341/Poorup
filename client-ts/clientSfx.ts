// SFX: restrained arcade blips synthesized with Web Audio (no asset files).
import { $ } from "./clientDom.js";
import { state } from "./clientState.js";

type DiceCompletionSoundPolicy = () => boolean;
type SoundCue = "die" | "rattle" | "thud" | "cash" | "spend" | "house" | "auction" | "bid" | "trade" | "step";

interface ToneNote {
  readonly freq: number;
  readonly dur: number;
  readonly vol: number;
  readonly when?: number;
}

interface DiceContact {
  readonly die?: unknown;
  readonly contact?: unknown;
  readonly gain?: unknown;
}

interface DiceContactCue {
  readonly freq: number;
  readonly dur: number;
  readonly vol: number;
}

let audioCtx: AudioContext | null = null;
let diceCompletionSoundPolicy: DiceCompletionSoundPolicy | null = null;

function announceSoundMessage(message: string) {
  const status = $("#music-status");
  if (status && status.textContent !== message) status.textContent = message;
}

function createAudioContext(): AudioContext | null {
  const audioWindow: typeof window & { webkitAudioContext?: typeof AudioContext } = window;
  const Context = audioWindow.AudioContext || audioWindow.webkitAudioContext;
  return Context ? new Context() : null;
}

function tone(freq: number, dur: number, vol = 0.035, when = 0, requiresRunning = false) {
  if (!state.sound) return false;
  try {
    audioCtx ||= createAudioContext();
    if (!audioCtx) return false;
    if (audioCtx.state === "suspended") audioCtx.resume()?.catch(() => announceSoundMessage("Sound is blocked. Activate a control to retry."));
    if (requiresRunning && audioCtx.state !== 'running') return false;
    const t0 = audioCtx.currentTime + when;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
    return true;
  } catch { return false; /* audio blocked */ }
}

const SOUND_TRACKS: Readonly<Record<SoundCue, readonly ToneNote[]>> = {
  die: [{ freq: 220, dur: 0.05, vol: 0.03 }],
  // dice rattle (roll start) and landing thud (total revealed)
  rattle: [{ freq: 300, dur: 0.03, vol: 0.02 }, { freq: 240, dur: 0.03, vol: 0.02, when: 0.05 }, { freq: 330, dur: 0.03, vol: 0.02, when: 0.1 }, { freq: 260, dur: 0.03, vol: 0.02, when: 0.15 }],
  thud: [{ freq: 110, dur: 0.09, vol: 0.045 }],
  cash: [{ freq: 660, dur: 0.06, vol: 0.03 }, { freq: 880, dur: 0.07, vol: 0.03, when: 0.06 }],
  // coin pitch falls when cash leaves the player
  spend: [{ freq: 880, dur: 0.06, vol: 0.03 }, { freq: 520, dur: 0.08, vol: 0.03, when: 0.06 }],
  house: [{ freq: 140, dur: 0.08, vol: 0.04 }],
  auction: [{ freq: 520, dur: 0.12, vol: 0.03 }, { freq: 390, dur: 0.14, vol: 0.03, when: 0.12 }],
  bid: [{ freq: 720, dur: 0.05, vol: 0.025 }],
  trade: [{ freq: 520, dur: 0.08, vol: 0.03 }, { freq: 780, dur: 0.1, vol: 0.03, when: 0.09 }],
  step: [{ freq: 180, dur: 0.03, vol: 0.02 }],
};

// Replacement is opt-in and limited to the old landing cue. The click rattle and
// every unrelated game sound keep their existing behavior.
export function registerDiceCompletionSoundPolicy(shouldReplace: DiceCompletionSoundPolicy | null | undefined) {
  if (typeof shouldReplace !== 'function') return () => {};
  diceCompletionSoundPolicy = shouldReplace;
  return () => { if (diceCompletionSoundPolicy === shouldReplace) diceCompletionSoundPolicy = null; };
}

const DICE_CONTACT_NOTES = {
  1: { freq: 108, dur: .048 },
  2: { freq: 157, dur: .027 },
  3: { freq: 188, dur: .027 },
} as const;

function noteForDiceContact(contact: unknown) {
  if (contact !== 1 && contact !== 2 && contact !== 3) return null;
  return DICE_CONTACT_NOTES[contact];
}

function volumeForDiceContact(gain: unknown) {
  if (typeof gain !== "number" || !Number.isFinite(gain) || gain <= 0) return null;
  return Math.min(1, gain) * .039;
}

// Convert a physics contact into a sound cue before touching Web Audio. Keeping this
// mapping pure means malformed contacts cannot create/resume an audio context.
function resolveDiceContactCue({ die, contact, gain }: DiceContact): DiceContactCue | null {
  if (die !== 0 && die !== 1) return null;
  const note = noteForDiceContact(contact);
  if (!note) return null;
  const volume = volumeForDiceContact(gain);
  if (volume === null) return null;
  return { freq: note.freq + die * 13, dur: note.dur, vol: volume };
}

export function playDiceContact(contact: DiceContact = {}) {
  const cue = resolveDiceContactCue(contact);
  if (!cue) return false;
  return tone(cue.freq, cue.dur, cue.vol, 0, true);
}

export function playSound(name: SoundCue) {
  if (!state.sound) return;
  if (name === 'thud' && diceCompletionSoundPolicy) {
    try { if (diceCompletionSoundPolicy()) return; } catch { /* keep normal audio if the preview fails */ }
  }
  const track = SOUND_TRACKS[name];
  if (!track) return;
  track.forEach((note) => tone(note.freq, note.dur, note.vol, note.when || 0));
}

export function resumeSuspendedAudioContext() {
  if (audioCtx?.state !== "suspended") return;
  audioCtx.resume()?.catch(() => announceSoundMessage("Sound is blocked. Activate a control to retry."));
}
