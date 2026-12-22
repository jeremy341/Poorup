// AIRPORT FLIGHTS: the flight desk dialog, the FLY button's visibility rule and the owner's fee
// steppers. The server prices every flight, so it only renders the options it receives
// (state.flights) and sends fly-to-airport and set-airport-fees.
import { esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state as roomState } from "./clientState.js";
import { closeSurface, openSurface, setSurfaceReturnFocus } from "./clientSurfaces.js";
import { emitWithTimeout } from "./clientRequestController.js";
import { closeButtonHTML } from "./clientCloseButton.js";

import type { AirportFeeKind as FeeKind, AirportFeeRow, AirportFeesModel } from "../client-v2/src/AirportFees";
import type { FlightDeskModel, FlightOption } from "../client-v2/src/FlightDesk";
import type { EmitWithTimeout } from "./economyUiTypes.js";

type FareBasis = FeeKind | "default";
interface QuotedFlight {
  readonly tileIndex: number;
  readonly fare: number;
  readonly basis: FareBasis;
  readonly payeeId: string | null;
  readonly affordable: boolean;
}
interface FlightProjection {
  readonly enabled: boolean;
  readonly defaultFare: number;
  readonly maxFee: number;
  readonly options: readonly QuotedFlight[];
}
interface FlightTile {
  readonly index: number;
  readonly name: string;
  readonly departureFee?: number;
  readonly arrivalFee?: number;
}
interface FlightSeat {
  readonly serverId?: string;
  readonly pos: number;
  readonly name: string;
}
interface FlightState {
  readonly flights?: FlightProjection | null;
  readonly serverTiles: readonly FlightTile[];
  readonly players: readonly FlightSeat[];
}
interface FlightAck {
  readonly success?: boolean;
  readonly error?: string;
}
interface FlightBooking { readonly tileIndex: number }
type AirportFeeChange = FlightBooking & (
  | { readonly departure: number; readonly arrival?: never }
  | { readonly arrival: number; readonly departure?: never }
);
type FlightReply = (result?: FlightAck) => void;

interface FlightHooks {
  readonly emitServer: (...args:
    | [event: "fly-to-airport", payload: FlightBooking, ack: FlightReply]
    | [event: "set-airport-fees", payload: AirportFeeChange, ack: FlightReply]
  ) => void;
  readonly renderAll: () => void;
  readonly notice: (message: string) => void;
}

const FEE_STEP = 10;
// Read the normalized room projection in place. The server still quotes,
// approves and settles a flight; the desk only selects a quoted destination.
const state = roomState as unknown as FlightState;
const emitFlightWithTimeout = emitWithTimeout as EmitWithTimeout;
const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector);

let host: FlightHooks = { emitServer: noop, renderAll: noop, notice: noop };
let selectedTile: number | null = null;
let booking = false;

function noop() {}

export function configureFlightUi(hooks: Partial<FlightHooks>) {
  host = { ...host, ...hooks };
}

function flights(): FlightProjection {
  return state.flights || { enabled: false, defaultFare: 100, maxFee: 200, options: [] };
}

function money(amount: number) {
  return `$${Number(amount || 0).toLocaleString()}`;
}

function serverTile(index?: number) {
  return state.serverTiles.find(entry => Number(entry.index) === Number(index)) || null;
}

function playerByServerId(serverId: string) {
  return state.players.find(player => player.serverId === serverId) || null;
}

/** True when the local player may book a flight right now (server-decided). */
function canFlyNow() {
  return flights().enabled && flights().options.length > 0;
}

function originTile() {
  return serverTile(state.players[0]?.pos);
}

const BASIS_LABEL = { arrival: "ARRIVAL FEE", departure: "DEPARTURE FEE", default: "STANDARD FARE" };

function ownerLine(option: QuotedFlight) {
  const owner = option.payeeId ? playerByServerId(option.payeeId) : null;
  if (!owner) return "BANK";
  return owner === state.players[0] ? "YOU" : owner.name;
}

function defaultSelection(options: readonly QuotedFlight[]) {
  const stillValid = options.find(option => option.tileIndex === selectedTile && option.affordable);
  if (stillValid) return stillValid.tileIndex;
  const cheapest = options.filter(option => option.affordable).sort((a, b) => a.fare - b.fare || a.tileIndex - b.tileIndex)[0];
  return cheapest ? cheapest.tileIndex : null;
}

function flightOptionProjection(option: QuotedFlight): FlightOption {
  const tile = serverTile(option.tileIndex);
  return {
    tileIndex: option.tileIndex,
    name: tile?.name || `AIRPORT ${option.tileIndex}`,
    line: `${BASIS_LABEL[option.basis] || "FARE"} · ${ownerLine(option)}`,
    selected: option.tileIndex === selectedTile,
    affordable: Boolean(option.affordable),
    free: option.fare === 0,
    price: option.fare === 0 ? "FREE" : money(option.fare),
  };
}

function optionRowHTML(option: FlightOption) {
  const need = option.affordable ? "" : `<span class="t-micro red">CAN'T AFFORD</span>`;
  return `<button class="flight-row${option.selected ? " is-selected" : ""}" type="button" role="radio" aria-checked="${option.selected}" data-flight-tile="${option.tileIndex}" ${option.affordable ? "" : "disabled"}>
      <span class="flight-row-main"><span class="t-label f13 g100">${esc(option.name)}</span><span class="t-micro ink-3">${esc(option.line)}</span></span>
      <span class="flight-row-price">${need}<strong class="t-label f16 ${option.free ? "green" : "g100"}">${option.price}</strong></span>
    </button>`;
}

function selectFlight(card: HTMLElement, tileIndex: number) {
  selectedTile = tileIndex;
  renderFlightDesk();
  const selected = card.querySelector<HTMLButtonElement>(`[data-flight-tile="${selectedTile}"]`);
  selected?.focus({ preventScroll: true });
  selected?.scrollIntoView({ block: "nearest" });
}

function flightDeskPriceLabel(chosen: QuotedFlight | null) {
  if (!chosen) return "PICK AN AIRPORT";
  return chosen.fare === 0 ? "FLY · FREE" : `FLY · ${money(chosen.fare)}`;
}

function flightDeskModel(card: HTMLElement): FlightDeskModel {
  const { options } = flights();
  selectedTile = defaultSelection(options);
  const chosen = options.find(option => option.tileIndex === selectedTile) || null;
  return {
    origin: originTile()?.name || "this airport",
    options: options.map(flightOptionProjection),
    label: booking ? "BOOKING…" : flightDeskPriceLabel(chosen),
    canBook: Boolean(chosen && !booking), onBook: bookSelectedFlight, onClose: closeFlightDesk,
    onSelect: tileIndex => selectFlight(card, tileIndex),
  };
}

function flightDeskBodyHTML(model: FlightDeskModel) {
  if (!model.options.length) return `<p class="t-body ink-2 flight-empty">No flights are available right now.</p>`;
  return `<div class="flight-list" role="radiogroup" aria-label="Destination airport">${model.options.map(optionRowHTML).join("")}</div>`;
}

function bindFlightOption(card: HTMLElement, button: HTMLButtonElement) {
  button.addEventListener("click", () => {
    selectFlight(card, Number(button.dataset.flightTile));
  });
}

function bindFlightDeskActions(card: HTMLElement) {
  card.querySelector("#flight-close")?.addEventListener("click", closeFlightDesk);
  card.querySelector("#flight-go")?.addEventListener("click", bookSelectedFlight);
  card.querySelectorAll<HTMLButtonElement>("[data-flight-tile]").forEach(button => bindFlightOption(card, button));
}

function renderFlightDeskFallback(card: HTMLElement, model: FlightDeskModel) {
  card.innerHTML = `<div class="flight-body">
      <div class="flight-head">
        <div><span class="t-micro g400">FLIGHT DESK</span><h2 class="t-section g100" id="flight-card-title">Fly from ${esc(model.origin)}</h2></div>
        ${closeButtonHTML({ id: "flight-close", label: "Close flight desk" })}
      </div>
      ${flightDeskBodyHTML(model)}
      <button class="cta-red flight-go" id="flight-go" type="button" ${model.canBook ? "" : "disabled"}><span class="cta-text cta-text-sm">${model.label}</span></button>
    </div>`;
  bindFlightDeskActions(card);
}

function renderFlightDesk() {
  const card = $("#flight-card");
  if (!card) return;
  const model = flightDeskModel(card);
  if (renderClientSlot("flightDesk", card, model)) return;
  renderFlightDeskFallback(card, model);
}

function bookSelectedFlight() {
  if (booking || selectedTile == null) return;
  booking = true;
  renderFlightDesk();
  emitFlightWithTimeout<"fly-to-airport", FlightBooking, FlightAck>(host.emitServer, "fly-to-airport", { tileIndex: selectedTile }, {
    onResponse: response => {
      booking = false;
      if (response?.success === false) {
        host.notice?.(response.error || "That flight could not be booked.");
        renderFlightDesk();
        return;
      }
      closeFlightDesk();
      host.renderAll();
    },
    onTimeout: () => {
      booking = false;
      host.notice?.("Flight booking timed out. The table will refresh when the connection returns.");
      renderFlightDesk();
    },
  });
}

export function openFlightDesk(trigger: EventTarget | null = null) {
  if (!canFlyNow()) return;
  booking = false;
  selectedTile = null;
  renderFlightDesk();
  if (trigger instanceof HTMLElement) setSurfaceReturnFocus(trigger);
  openSurface("#flight-modal", "#flight-go");
}

export function closeFlightDesk() {
  closeSurface("#flight-modal");
}

export function renderFlightDeskIfOpen() {
  const modal = $("#flight-modal");
  if (!modal || modal.classList.contains("is-hidden")) return;
  if (!canFlyNow()) {
    closeFlightDesk();
    return;
  }
  renderFlightDesk();
}

/* ---------- owner fee steppers (rendered inside the deed manager) ---------- */

function airportFeesApply(tile: { readonly kind: string } | null) {
  return flights().enabled && tile?.kind === "railroad";
}

function clampFee(value: number) {
  return Math.max(0, Math.min(flights().maxFee, value));
}

function stepperHTML({ kind, label, value, canLower, canRaise }: AirportFeeRow) {
  return `<div class="fee-row"><span class="t-label f12 g100">${label}</span>
      <div class="fee-stepper" role="group" aria-label="${label} fee">
        <button class="btn-dark fee-step" type="button" data-airport-fee="${kind}" data-delta="${-FEE_STEP}" aria-label="Lower ${label.toLowerCase()} fee" ${canLower ? "" : "disabled"}><span class="t-label f13">−</span></button>
        <output class="t-label f14 g100 fee-value" aria-live="polite">${value}</output>
        <button class="btn-dark fee-step" type="button" data-airport-fee="${kind}" data-delta="${FEE_STEP}" aria-label="Raise ${label.toLowerCase()} fee" ${canRaise ? "" : "disabled"}><span class="t-label f13">+</span></button>
      </div>
    </div>`;
}

function airportFee(entry: FlightTile | null, kind: FeeKind) {
  const value = entry?.[`${kind}Fee`];
  return typeof value === "number" && Number.isInteger(value) ? value : flights().defaultFare;
}

function feeRow(entry: FlightTile | null, kind: FeeKind, label: string): AirportFeeRow {
  const value = airportFee(entry, kind);
  return { kind, label, value: money(value), canLower: !(value <= 0), canRaise: !(value >= flights().maxFee) };
}

function stepAirportFee(tileIndex: number, kind: FeeKind, delta: number) {
  const current = airportFee(serverTile(tileIndex), kind);
  const next = clampFee(current + delta);
  if (next === current) return;
  const payload: AirportFeeChange = kind === "departure" ? { tileIndex, departure: next } : { tileIndex, arrival: next };
  host.emitServer("set-airport-fees", payload, response => {
    if (response?.success === false) host.notice?.(response.error || "Fees could not be saved.");
    host.renderAll();
  });
}

interface FeeTile { readonly i: number; readonly kind: string }

/** One view of the fee block for both renderers: steppers for the owner, a read-out for everyone else. */
export function airportFeesModel(tile: FeeTile | null, mine: boolean): AirportFeesModel | null {
  if (!tile || !airportFeesApply(tile)) return null;
  const entry = serverTile(tile.i);
  if (!mine) {
    return { editable: false, departure: money(airportFee(entry, "departure")), arrival: money(airportFee(entry, "arrival")),
      standard: money(flights().defaultFare) };
  }
  return {
    editable: true, step: FEE_STEP,
    rows: [feeRow(entry, "departure", "DEPARTURE"), feeRow(entry, "arrival", "ARRIVAL")],
    onStep: (kind, delta) => stepAirportFee(tile.i, kind, delta),
  };
}

/** The deed manager and tile popup block. With React installed this is only the host element; mountAirportFees fills it. */
export function airportFeesHTML(tile: FeeTile | null, mine: boolean) {
  const model = airportFeesModel(tile, mine);
  if (!model) return "";
  if (hasClientRenderer("airportFees")) return `<div class="fee-block"></div>`;
  if (!model.editable) {
    return `<div class="fee-block"><span class="t-micro g400">FLIGHT FEES</span><p class="t-label f12 g100">DEPARTURE ${model.departure} · ARRIVAL ${model.arrival}</p><p class="t-micro ink-3">STANDARD FARE ${model.standard} · Arrival fee first, then departure or standard fare. You never pay yourself.</p></div>`;
  }
  return `<div class="fee-block"><span class="t-micro g400">FLIGHT FEES</span>
      ${model.rows.map(stepperHTML).join("\n      ")}
      <p class="t-micro ink-3">Departure applies when the destination has no eligible owner. You never pay yourself.</p>
    </div>`;
}

function bindAirportFees(root: HTMLElement, tile: FeeTile) {
  root.querySelectorAll<HTMLButtonElement>("[data-airport-fee]").forEach(button => button.addEventListener("click", () => {
    const kind = button.dataset.airportFee;
    if (kind !== "departure" && kind !== "arrival") return;
    stepAirportFee(tile.i, kind, Number(button.dataset.delta));
  }));
}

/** Call once the card markup from airportFeesHTML is in the document. */
export function mountAirportFees(root: HTMLElement, tile: FeeTile, mine: boolean) {
  if (!hasClientRenderer("airportFees")) {
    if (mine) bindAirportFees(root, tile);
    return;
  }
  const model = airportFeesModel(tile, mine);
  if (model) renderClientSlot("airportFees", root.querySelector(".fee-block"), model);
}

export function bindFlightUi() {
  $("#flight-scrim")?.addEventListener("click", closeFlightDesk);
}
