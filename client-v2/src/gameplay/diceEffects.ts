interface RollPacket {
  readonly roomCode?: unknown;
  readonly sequence?: unknown;
  readonly dice?: unknown;
}
interface Sequence {
  readonly roomCode: string;
  readonly sequence: number;
}
interface SequenceCursor {
  roomCode: string | null;
  sequence: number | null;
}

function readSequence(snapshot: RollPacket): Sequence | null {
  const sequence = Number(snapshot.sequence);
  return Number.isSafeInteger(sequence) && sequence >= 0
    ? { roomCode:String(snapshot.roomCode || ''), sequence } : null;
}

function validDieFace(face: unknown): face is number {
  return typeof face === 'number' && Number.isInteger(face) && face >= 1 && face <= 6;
}

function readDiceTotal(dice: unknown): number | null {
  if (!Array.isArray(dice) || dice.length !== 2) return null;
  const [first,second]: unknown[] = dice;
  return validDieFace(first) && validDieFace(second) ? first + second : null;
}

function advanceRollSequence(next: Sequence, current: SequenceCursor): boolean {
  if (current.roomCode !== next.roomCode || current.sequence === null) {
    current.roomCode = next.roomCode;
    current.sequence = next.sequence;
    return false;
  }
  if (next.sequence <= current.sequence) return false;
  current.sequence = next.sequence;
  return true;
}

export function createDiceRollSequenceTracker(onRoll: (total: number) => void = () => {}) {
  const current: SequenceCursor = { roomCode:null, sequence:null };
  return {
    receive(snapshot: RollPacket = {}): number | null {
      const next = readSequence(snapshot);
      if (!next || !advanceRollSequence(next, current)) return null;
      const total = readDiceTotal(snapshot.dice);
      if (total !== null) onRoll(total);
      return total;
    },
  };
}

const LIVE_REGION_REGISTER_MS = 60;
const REVIEW_HOLD_MS = 900;

export function createDiceRollAnnouncer(
  documentForView: () => Document,
  windowForView: () => Pick<Window, 'clearTimeout' | 'setTimeout'>,
) {
  let hideTimer: number | undefined;
  return function showDiceRollTotal(total: number): void {
    const document = documentForView();
    const boardArea = document.querySelector('#view-game .board-area');
    if (!boardArea) return;
    let announcement = boardArea.querySelector<HTMLElement>('.dice-roll-total');
    const created = !announcement;
    if (!announcement) {
      announcement = document.createElement('div');
      announcement.className = 'dice-roll-total';
      announcement.setAttribute('role','status');
      announcement.setAttribute('aria-live','polite');
      boardArea.append(announcement);
    }

    const window = windowForView();
    const region = announcement;
    window.clearTimeout(hideTimer);
    const reveal = () => {
      region.textContent = String(total);
      region.setAttribute('aria-label',`Dice total: ${total}`);
      region.classList.remove('is-visible');
      void region.offsetWidth;
      region.classList.add('is-visible');
      hideTimer = window.setTimeout(() => region.classList.remove('is-visible'), REVIEW_HOLD_MS);
    };
    // A fresh live region needs one beat to be registered before reading the
    // update. For an existing element, announce immediately.
    if (created) hideTimer = window.setTimeout(reveal, LIVE_REGION_REGISTER_MS);
    else reveal();
  };
}
