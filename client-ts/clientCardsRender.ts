// CARD FACE RENDERING: the Surprise/Treasure card art used by the
// reveal modal and the full-deck gallery.
import { esc } from "./clientDom.js";
import { tileIconHTML } from "./clientBoardRender.js";
import type { CardFaceModel } from "../client-v2/src/CardDialogs";
import type { CardPresentation, ModalTile } from "./clientGameModalTypes.js";

interface SequenceOptions { readonly index?: number | null; readonly total?: number | null }
interface CardHTMLOptions extends SequenceOptions { readonly buttonId?: string | null }

const VARIABLE_ACTIONS = ["repairs", "payEach", "collectFromEach", "nearestRailroad", "nearestUtility"];

function cardDeckMeta(kind: string) {
  if (kind === "chance") return { label: "SURPRISE", color: "#d74438" };
  return { label: "TREASURE", color: "#cfa75f" };
}

function outcomeLabelFor(action: string) {
  if (["repairs", "payEach"].includes(action)) return "PAID TOTAL";
  if (action === "collectFromEach") return "COLLECTED TOTAL";
  if (["nearestRailroad", "nearestUtility"].includes(action)) return "SUPPORT RENT";
  if (action === "pay") return "PAID";
  if (["collect", "collectStart"].includes(action)) return "COLLECTED";
  return "RESULT";
}

function amountLabelFor(amount: number, variableAction: boolean) {
  if (amount > 0) return `+$${amount}`;
  if (amount < 0) return `−$${Math.abs(amount)}`;
  if (variableAction) return "VARIABLE";
  return "RESOLVED";
}

function amountClass(amount: number): CardFaceModel["tone"] {
  if (amount > 0) return "positive";
  if (amount < 0) return "negative";
  return "neutral";
}

function cardTitleHTML(titleId: string, text?: string | null) {
  if (!titleId) return `<h3 class="t-section card-reveal-name">${esc(text)}</h3>`;
  return `<h3 class="t-section card-reveal-name" id="${titleId}">${esc(text)}</h3>`;
}

function cardButtonHTML(buttonId: string | null) {
  if (!buttonId) return "";
  return `<button class="card-reveal-btn" id="${buttonId}" type="button"><span class="t-micro">TAP TO CONTINUE</span></button>`;
}

function outcomeHTML(amount: number, action: string) {
  const variable = VARIABLE_ACTIONS.includes(action);
  if (amount === 0 && !variable) return "";
  return `<div class="card-reveal-outcome">
        <span class="card-reveal-outcome-label t-micro ink-3">${outcomeLabelFor(action)}</span>
        <strong class="card-reveal-amount ${amountClass(amount)}">${amountLabelFor(amount, variable)}</strong>
      </div>`;
}

function sequenceHTML(index: number | null, total: number | null) {
  const isSequence = index !== null && total !== null && Number.isInteger(index) && Number.isInteger(total);
  if (!isSequence) return "";
  return `<span class="card-reveal-sequence t-micro ink-3">${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span>`;
}

// The icon HTML comes only from the same shipped tile-art renderer as legacy.
export function cardFaceView(tile: ModalTile, ev: CardPresentation, { index = null, total = null }: SequenceOptions = {}): CardFaceModel {
  const amount = Number(ev.cash) || 0;
  const meta = cardDeckMeta(tile.kind);
  const variable = VARIABLE_ACTIONS.includes(ev.action);
  return {
    kind: tile.kind, tone: amountClass(amount), accent: meta.color,
    iconHTML: tileIconHTML(tile), deck: meta.label, text: String(ev.text ?? ''),
    sequence: index !== null && total !== null && Number.isInteger(index) && Number.isInteger(total)
      ? `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}` : null,
    outcome: amount || variable ? {
      label: outcomeLabelFor(ev.action), amount: amountLabelFor(amount, variable),
    } : null,
  };
}

export function cardFaceHTML(tile: ModalTile, ev: CardPresentation, { index = null, total = null, buttonId = null }: CardHTMLOptions = {}) {
  const amount = Number(ev.cash) || 0;
  const meta = cardDeckMeta(tile.kind);
  const titleId = buttonId ? "card-reveal-title" : "";
  return `<article class="card-reveal-card" data-deck="${tile.kind}" data-tone="${amountClass(amount)}" style="--cr-accent:${meta.color}">
    <div class="card-reveal-rail"></div>
    <div class="card-reveal-body">
      <div class="card-reveal-top">
        <div class="card-reveal-icon" aria-hidden="true">${tileIconHTML(tile)}</div>
        <span class="card-reveal-kind t-micro">${meta.label}</span>
        ${sequenceHTML(index, total)}
      </div>
      ${cardTitleHTML(titleId, ev.text)}
      <div class="card-reveal-foot">
        ${outcomeHTML(amount, ev.action)}
        ${cardButtonHTML(buttonId)}
      </div>
    </div>
  </article>`;
}
