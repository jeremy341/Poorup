// Profile history state, presentation, and event delegation shared by the
// stock client and the React shell. Owner records stay in this controller:
// only display summaries and controls cross into the React view model.
import { focusProfileTabWithKey } from "./profileTabKeys.js";

export type AccountId = string | null | undefined;
type RecordedNumber = number | string | null;
interface HistoryParticipant {
  readonly [field: string]: unknown;
  readonly accountId?: AccountId;
  readonly finalPlacement?: RecordedNumber;
  readonly bankrupt?: boolean;
  readonly displayNameAtMatch?: string;
  readonly endingCash?: RecordedNumber;
  readonly propertyCount?: RecordedNumber;
  readonly properties?: RecordedNumber;
}
interface WorthRow { readonly round?: RecordedNumber; readonly worth?: readonly RecordedNumber[] }
interface NetResult { readonly accountId?: AccountId; readonly net?: RecordedNumber }
interface HistoryEvent { readonly name?: string; readonly title?: string }
export interface HistoryEntry {
  readonly [field: string]: unknown;
  readonly matchId?: string;
  readonly participants?: readonly HistoryParticipant[] | null;
  readonly endingCash?: RecordedNumber;
  readonly properties?: RecordedNumber;
  readonly finalPlacement?: RecordedNumber;
  readonly bankrupt?: boolean;
  readonly result?: string;
  readonly won?: boolean;
  readonly completedAt?: string | number | null;
  readonly playedAt?: string | number | null;
  readonly netWorthTimeline?: readonly WorthRow[] | null;
  readonly globalEvents?: readonly (string | HistoryEvent | null)[] | null;
  readonly rulesetOverrides?: readonly unknown[] | null;
  readonly boardVariant?: string | null;
  readonly casino?: readonly (NetResult | null)[] | null;
  readonly market?: readonly (NetResult | null)[] | null;
}
export interface HistoryAccount {
  readonly id?: AccountId;
  readonly history?: readonly HistoryEntry[] | null;
  readonly matchHistory?: readonly HistoryEntry[] | null;
  readonly stats?: { readonly gamesPlayed?: RecordedNumber } | null;
}
type OwnerRecord = HistoryEntry | null | undefined;
type OwnerRecords = ReadonlyMap<string, HistoryEntry>;
type HistoryFilters = { result: string; board: string; houseRules: boolean };
type DisplayCell = readonly [label: string, value: string, tone: string];
type ProfileHistoryContext = { readonly accountId?: AccountId; readonly ownerRecord?: OwnerRecord; readonly best?: boolean };
export interface HistoryFilter {
  readonly id: string;
  readonly label: string;
  readonly pressed: boolean;
}
export interface HistoryToolbar {
  readonly results: readonly HistoryFilter[];
  readonly boards: readonly string[];
  readonly selectedBoard: string;
  readonly houseRules: HistoryFilter | null;
  readonly bulk: boolean;
}
interface HistoryRound {
  readonly date: string;
  readonly result: string;
  readonly tone: "green" | "g100";
  readonly description: string;
}
export interface SubjectMatch {
  readonly completedAt?: string | null;
  readonly placement?: number | null;
  readonly players?: number;
  readonly events?: number;
}
type History =
  | { readonly kind: "computer"; readonly matches: readonly HistoryRound[] }
  | { readonly kind: "empty"; readonly message: string }
  | { readonly kind: "account"; readonly count: string; readonly note: string; readonly toolbar: HistoryToolbar; readonly showRows: boolean;
      readonly summary: { readonly cells: readonly DisplayCell[]; readonly showTrend: boolean } };
export type ProfileHistoryModel = History & { readonly revision: number };

type DateFormat = (value: unknown, fallback?: string) => string;
interface HistoryChartSpec {
  readonly kind: "line";
  readonly unit: "dollars";
  readonly title: string;
  readonly labels: readonly string[];
  readonly series: readonly { readonly id: string; readonly name: string; readonly values: readonly (RecordedNumber | undefined)[] }[];
}
interface ProfileHistoryHost {
  readonly state: {
    readonly account?: { readonly account?: HistoryAccount | null } | null;
    readonly profileSubject?: { readonly matches: readonly SubjectMatch[] } | null;
  };
  getDocument(): Document;
  escape(value: unknown): string;
  formatHistoryDate: DateFormat;
  formatHistoryDateTime: DateFormat;
  formatHistoryMoney: DateFormat;
  formatSignedMoney: DateFormat;
  hydrateSprites(root: HTMLElement): void;
  hasClientRenderer(slot: "profileHistory"): boolean;
  renderClientSlot(slot: "profileHistory", root: HTMLElement, model: ProfileHistoryModel): boolean;
  sparklineSVG(values: readonly (number | null)[], options: { width: number; height: number; label: string }): string;
  mountChart(root: HTMLElement, spec: HistoryChartSpec, options: { label: string }): unknown;
  disposeChart(root: HTMLElement): void;
  isChartMounted(root: HTMLElement): boolean;
}

function isList<T>(value: readonly T[] | null | undefined): value is readonly T[] {
  return Array.isArray(value);
}

function cleanHistory(entries: readonly HistoryEntry[]): HistoryEntry[] {
  return entries.filter((entry) => entry && typeof entry === "object").slice(0, 50);
}

export function accountHistoryList(account: HistoryAccount | null | undefined): HistoryEntry[] {
  const matchHistory = isList(account?.matchHistory) ? account.matchHistory : null;
  if (matchHistory && matchHistory.length) return cleanHistory(matchHistory);
  if (isList(account?.history)) return cleanHistory(account.history);
  return [];
}

export function ownParticipant(entry: HistoryEntry, accountId: AccountId): HistoryParticipant | null {
  if (!isList(entry.participants)) return null;
  return entry.participants.find((item) => item.accountId === accountId) || null;
}

export function categoricalOutcome(entry: HistoryEntry, accountId: AccountId) {
  const participant = ownParticipant(entry, accountId);
  if (participant?.bankrupt === true) return "BANKRUPT";
  if (entry.bankrupt === true) return "BANKRUPT";
  const placementOutcomeValue = placementOutcome(participant, entry);
  if (placementOutcomeValue) return placementOutcomeValue;
  return fallbackOutcome(entry);
}

function placementOutcome(participant: HistoryParticipant | null, entry: HistoryEntry) {
  const placement = Number(participant?.finalPlacement ?? entry.finalPlacement);
  if (!Number.isInteger(placement) || placement <= 0) return "";
  if (placement === 1) return "WIN";
  return `PLACED #${placement}`;
}

function fallbackOutcome(entry: HistoryEntry) {
  const result = String(entry.result || "").toUpperCase();
  if (result === "WIN") return "WIN";
  if (entry.won === true) return "WIN";
  if (result === "ROUND") return "ROUND COMPLETE";
  if (entry.won === false) return "ROUND COMPLETE";
  return "NOT RECORDED";
}

export function createProfileHistory(host: ProfileHistoryHost) {
  const {
    state, escape: esc, hydrateSprites, hasClientRenderer, renderClientSlot,
    formatHistoryDate, formatHistoryDateTime, formatHistoryMoney, formatSignedMoney,
    sparklineSVG, mountChart, disposeChart, isChartMounted,
  } = host;
  const $ = (selector: string) => host.getDocument().querySelector<HTMLElement>(selector);

  function listSize(list: unknown, fallback: number | null) {
    if (Array.isArray(list)) return list.length;
    return fallback;
  }

  function deedCount(participant: HistoryParticipant | null, entry: HistoryEntry) {
    if (participant?.propertyCount != null) return participant.propertyCount;
    if (entry.properties != null) return entry.properties;
    return null;
  }

  function profileHistoryToggleAccessibleName(currentName: unknown, expanded: boolean) {
    const name = String(currentName || "");
    const action = expanded ? "Hide details" : "Show details";
    return /^(Show|Hide) details/.test(name)
      ? name.replace(/^(Show|Hide) details/, action)
      : `${action} for match`;
  }

  function safeId(value: unknown) {
    return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
  }

  function recordedText(recordValue: HistoryEntry | HistoryParticipant | null | undefined, key: string, format: (value: unknown) => string = String) {
    if (!recordValue || !Object.prototype.hasOwnProperty.call(recordValue, key) || recordValue[key] == null) return "NOT RECORDED";
    return format(recordValue[key]);
  }

  function detailField(label: string, value: string, tone = "g100") {
    return `<div class="profile-history-detail-field"><dt class="t-micro ink-3">${label}</dt><dd class="t-label f12 ${tone}">${value}</dd></div>`;
  }

  function ownParticipantResult(recordValue: OwnerRecord, accountId: AccountId) {
    return ownParticipant(recordValue || {}, accountId);
  }

  function matchResult(recordValue: OwnerRecord, accountId: AccountId) {
    if (!recordValue) return "NOT RECORDED";
    return categoricalOutcome(recordValue, accountId);
  }

  function formatDuration(value: unknown) {
    const seconds = Math.max(0, Math.floor(Number(value) || 0));
    if (!seconds) return "0:00";
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function resultTone(result: string) {
    if (result === "WIN") return "green";
    if (result === "BANKRUPT") return "red";
    return "g100";
  }

  function placementLabel(recordValue: OwnerRecord, participant: HistoryParticipant | null) {
    const placement = participant?.finalPlacement ?? recordValue?.finalPlacement;
    if (placement == null) return "NOT RECORDED";
    const participants = recordValue?.participants;
    const field = isList(participants) && participants.length ? ` OF ${participants.length}` : "";
    return `#${esc(placement)}${field}`;
  }

  function rulesLabel(recordValue: OwnerRecord) {
    const overrides = recordValue?.rulesetOverrides;
    if (!isList(overrides)) return "NOT RECORDED";
    return overrides.length ? `${overrides.length} HOUSE RULE${overrides.length === 1 ? "" : "S"}` : "STANDARD RULES";
  }

  function historySummaryFields(recordValue: OwnerRecord, participant: HistoryParticipant | null, result: string) {
    const board = recordValue?.boardVariant;
    return [
      detailField("RESULT", esc(result), resultTone(result)),
      detailField("PLACEMENT", placementLabel(recordValue, participant)),
      detailField("COMPLETED", esc(formatHistoryDateTime(recordValue?.completedAt))),
      detailField("DURATION", esc(recordedText(recordValue, "durationSeconds", formatDuration))),
      detailField("ROUNDS", esc(recordedText(recordValue, "roundCount"))),
      detailField("BOARD", board == null ? "NOT RECORDED" : esc(String(board).toUpperCase())),
      detailField("RULES", esc(rulesLabel(recordValue)), hasHouseRules(recordValue) ? "g300" : "g100"),
      detailField("MATCH", esc(recordedText(recordValue, "matchId")), "g-muted"),
    ].join("");
  }

  function placementRank(player: HistoryParticipant) {
    const placement = Number(player?.finalPlacement);
    return Number.isInteger(placement) && placement > 0 ? placement : Infinity;
  }

  function byPlacement(a: HistoryParticipant, b: HistoryParticipant) {
    const left = placementRank(a);
    const right = placementRank(b);
    return left === right ? 0 : left - right;
  }

  function historyPlayerTags(player: HistoryParticipant, you: boolean) {
    const youTag = you ? '<em class="profile-history-tag is-you">YOU</em>' : "";
    const bankruptTag = player.bankrupt === true ? '<em class="profile-history-tag is-bankrupt">BANKRUPT</em>' : "";
    return youTag + bankruptTag;
  }

  function historyPlayerRow(player: HistoryParticipant, accountId: AccountId) {
    const you = accountId != null && player.accountId === accountId;
    const rank = player.finalPlacement == null ? "NOT RECORDED" : `#${esc(player.finalPlacement)}`;
    const cash = player.endingCash == null ? "-" : esc(formatHistoryMoney(player.endingCash, "-"));
    const deeds = player.propertyCount == null ? "-" : `${esc(player.propertyCount)} ${Number(player.propertyCount) === 1 ? "DEED" : "DEEDS"}`;
    return `<li class="profile-history-player${you ? " is-you" : ""}"><strong class="profile-history-player-rank t-label f12">${rank}</strong><span class="profile-history-player-name t-label f12">${esc(player.displayNameAtMatch || "PLAYER")}${historyPlayerTags(player, you)}</span><span class="profile-history-player-cash t-label f12">${cash}</span><span class="profile-history-player-deeds t-micro ink-3">${deeds}</span></li>`;
  }

  function historyPlayerRows(recordValue: OwnerRecord, accountId: AccountId) {
    const participants = recordValue?.participants;
    if (!isList(participants) || !participants.length) return "<li>NOT RECORDED</li>";
    return [...participants].sort(byPlacement).map((player) => historyPlayerRow(player, accountId)).join("");
  }

  function netField(label: string, list: HistoryEntry["casino"], accountId: AccountId) {
    const entry = (isList(list) ? list : []).find((item) => item?.accountId === accountId);
    const net = Number(entry?.net);
    if (!entry || entry.net == null || !Number.isFinite(net)) return detailField(label, "NOT RECORDED");
    return detailField(label, esc(formatSignedMoney(net)), net > 0 ? "green" : net < 0 ? "red" : "g100");
  }

  function historyEconomyFields(recordValue: OwnerRecord, participant: HistoryParticipant | null, accountId: AccountId) {
    return [
      detailField("ENDING CASH", esc(recordedText(participant, "endingCash", (value) => formatHistoryMoney(value)))),
      detailField("PROPERTIES", historyPropertyCount(participant)),
      detailField("ITEMS HELD", esc(recordedText(participant, "itemsHeld"))),
      detailField("REBATE EARNED", esc(recordedText(participant, "matchRebate", (value) => formatHistoryMoney(value)))),
      detailField("BEST TRADE", esc(recordedText(participant, "bestTradeNet", (value) => formatHistoryMoney(value)))),
      netField("CASINO NET", recordValue?.casino, accountId),
      netField("MARKET NET", recordValue?.market, accountId),
      detailField("TRADES", esc(recordedText(recordValue, "tradesCompleted"))),
      detailField("AUCTIONS", esc(recordedText(recordValue, "auctionsCompleted"))),
      detailField("CONTRACTS", esc(recordedText(recordValue, "playerContracts", (items) => Array.isArray(items) ? String(items.length) : "NOT RECORDED"))),
    ].join("");
  }

  function historyPropertyCount(participant: HistoryParticipant | null) {
    const propertyCount = participant?.propertyCount ?? participant?.properties;
    if (propertyCount == null) return "NOT RECORDED";
    return esc(propertyCount);
  }

  function historyEventList(recordValue: OwnerRecord) {
    const events = recordValue?.globalEvents;
    if (!isList(events)) return "<p>NOT RECORDED</p>";
    if (!events.length) return "<p>NO GLOBAL EVENTS THIS ROUND</p>";
    return `<ul>${events.map((event) => `<li>${esc(historyEventName(event))}</li>`).join("")}</ul>`;
  }

  function historyEventName(event: string | HistoryEvent | null) {
    if (typeof event === "string") return event;
    if (event?.name) return event.name;
    if (event?.title) return event.title;
    return "EVENT";
  }

  function netWorthRoundLabel(row: WorthRow) {
    return `R${Math.max(0, Math.floor(Number(row?.round) || 0))}`;
  }

  function netWorthSeatSeries(participant: HistoryParticipant, index: number, accountId: AccountId, rows: readonly WorthRow[]) {
    const isYou = participant?.accountId === accountId;
    return {
      id: participant?.accountId || `seat-${index}`,
      name: `${participant?.displayNameAtMatch || "PLAYER"}${isYou ? " (you)" : ""}`,
      values: rows.map((row) => (isList(row?.worth) ? row.worth[index] : null)),
    };
  }

  /** Net worth per round as a multi-line chart spec: you first (solid, primary), then the other seats. */
  function profileHistoryRowHTML(entry: HistoryEntry, index: number, total: number, context: ProfileHistoryContext = {}) {
    const { accountId, ownerRecord = null, best = false } = context;
    const matchId = typeof entry.matchId === "string" ? entry.matchId : "";
    const date = formatHistoryDate(entry.completedAt || entry.playedAt);
    const outcome = matchResult(entry, accountId);
    const won = outcome === "WIN";
    const bankrupt = outcome === "BANKRUPT";
    const deeds = deedCount(ownParticipant(entry, accountId), entry);
    const lead = String(total - index).padStart(2, "0");
    const detailId = `profile-history-details-${safeId(matchId)}`;
    const stats = [
      historyStat("PLAYERS", listSize(entry.participants, null)),
      historyStat("DEEDS", deeds),
      historyStat("ENDING CASH", ownerEndingCash(ownerRecord, accountId)),
      historyStat("EVENTS", listSize(entry.globalEvents, null)),
    ].join("");
    const rowContent = `<span class="profile-history-index t-micro ink-3">${lead}</span><span class="profile-history-main"><strong class="t-label f12 ${resultTone(outcome)}">${esc(outcome)}</strong><span class="profile-history-subline"><span class="t-micro ink-3">${esc(date)}</span>${historyChips(entry, best)}</span></span><span class="profile-history-meta">${stats}</span>`;
    const summary = matchId
      ? `<button type="button" class="profile-history-toggle" aria-label="Show details for ${esc(date)}: ${esc(outcome)}" aria-expanded="false" aria-controls="${detailId}" data-profile-history-toggle="${esc(matchId)}">${rowContent}<span class="profile-history-toggle-label t-micro g400" aria-hidden="true">DETAILS +</span></button>`
      : `<div class="profile-history-summary">${rowContent}<span class="profile-history-toggle-label is-static t-micro ink-3">DETAILS NOT RECORDED</span></div>`;
    return `<article class="profile-history-row${won ? " is-win" : ""}${bankrupt ? " is-bankrupt" : ""}" data-profile-history-row="${esc(matchId)}">${summary}${matchId ? ownerDetailsPanels(ownerRecord, accountId, detailId) : ""}</article>`;
  }

  /* Which rows are open (and on which detail tab) outlives a re-render, so a sound
     toggle or an account sync never folds the round the player is reading. */
  const openHistoryRows = new Map<string, string>();

  /** Charts exist only while their tab is showing: hidden panels have no width, and each mount owns an observer. */
  function syncHistoryChart(row: HTMLElement | null) {
    const host = row?.querySelector<HTMLElement>(".profile-history-chart");
    if (!host) return;
    if (host.closest("[hidden]")) {
      disposeChart(host);
      return;
    }
    if (isChartMounted(host)) return;
    const account = state.account?.account;
    const record = (isList(account?.matchHistory) ? account.matchHistory : []).find((entry) => entry?.matchId === host.dataset.profileHistoryChart);
    const spec = historyNetWorthChartSpec(record, account?.id);
    if (spec) mountChart(host, spec, { label: spec.title });
  }

  function setProfileHistoryExpanded(toggle: HTMLElement, expanded: boolean) {
    const document = host.getDocument();
    const id = toggle.getAttribute("aria-controls");
    const details = id ? document.getElementById(id) : null;
    if (!details) return false;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", profileHistoryToggleAccessibleName(toggle.getAttribute("aria-label"), expanded));
    toggle.querySelector("[aria-hidden='true']")?.replaceChildren(document.createTextNode(expanded ? "DETAILS −" : "DETAILS +"));
    details.hidden = !expanded;
    const matchId = toggle.dataset.profileHistoryToggle;
    if (matchId !== undefined) {
      if (!expanded) openHistoryRows.delete(matchId);
      else if (!openHistoryRows.has(matchId)) openHistoryRows.set(matchId, "summary");
    }
    syncHistoryChart(toggle.closest<HTMLElement>("[data-profile-history-row]"));
    return true;
  }

  function selectProfileHistoryDetailTab(tab: HTMLElement) {
    const details = tab.closest<HTMLElement>(".profile-history-details");
    if (!details) return;
    const selected = tab.getAttribute("aria-controls");
    details.querySelectorAll<HTMLElement>("[data-profile-history-detail-tab]").forEach((button) => {
      const active = button === tab;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    details.querySelectorAll<HTMLElement>("[role='tabpanel']").forEach((panel) => {
      panel.hidden = panel.id !== selected;
    });
    const row = tab.closest<HTMLElement>("[data-profile-history-row]");
    const matchId = row?.dataset.profileHistoryRow;
    const tabKey = tab.dataset.profileHistoryDetailTab;
    if (matchId !== undefined && tabKey !== undefined) openHistoryRows.set(matchId, tabKey);
    syncHistoryChart(row);
  }

  function restoreOpenHistoryRows(root: HTMLElement) {
    const rows = [...root.querySelectorAll<HTMLElement>("[data-profile-history-row]")];
    for (const [matchId, tabKey] of [...openHistoryRows]) {
      const row = rows.find((candidate) => candidate.dataset.profileHistoryRow === matchId);
      const toggle = row?.querySelector<HTMLElement>("[data-profile-history-toggle]");
      if (!row || !toggle || !setProfileHistoryExpanded(toggle, true)) {
        openHistoryRows.delete(matchId);
        continue;
      }
      const tab = [...row.querySelectorAll<HTMLElement>("[data-profile-history-detail-tab]")].find((button) => button.dataset.profileHistoryDetailTab === tabKey);
      if (tab) selectProfileHistoryDetailTab(tab);
    }
  }

  function emptyHistoryMessage(account: HistoryAccount | null) {
    return account
      ? "NO COMPLETED ROUNDS YET. YOUR FIRST FINISH WILL APPEAR HERE."
      : "SIGN IN TO KEEP A SERVER-SYNCED ROUND HISTORY.";
  }

  function emptyHistoryPanelHTML(account: HistoryAccount | null) {
    const message = emptyHistoryMessage(account);
    return `<section class="panel noise pad-16 profile-empty-panel"><div class="section-title"><span data-sprite="diamond" data-size="3"></span><h2 class="t-section g300">Completed rounds</h2></div><p class="t-body ink-2">${message}</p><p class="t-micro ink-3">Only completed server rounds appear here. Guest play remains available without an account.</p></section>`;
  }

  /* ---------- summary strip, filters, count ---------- */

  function placementNumber(entry: HistoryEntry, accountId: AccountId) {
    const placement = Number(ownParticipant(entry, accountId)?.finalPlacement ?? entry.finalPlacement);
    return Number.isInteger(placement) && placement > 0 ? placement : null;
  }

  /** Record-level numbers for the strip above the list. `cashTrend` runs oldest to newest. */
  function profileHistorySummary(history: readonly HistoryEntry[], accountId: AccountId, ownerRecords: OwnerRecords = new Map()) {
    const outcomes = history.map((entry) => matchResult(entry, accountId));
    const known = outcomes.filter((outcome) => outcome === "WIN" || outcome === "BANKRUPT" || outcome.startsWith("PLACED #"));
    const wins = outcomes.filter((outcome) => outcome === "WIN").length;
    const placements = history.map((entry) => placementNumber(entry, accountId)).filter((placement) => placement !== null);
    let winStreak = 0;
    for (const outcome of outcomes) {
      if (outcome !== "WIN") break;
      winStreak += 1;
    }
    const cashes = history.map((entry) => ownerCashValue((entry.matchId === undefined ? null : ownerRecords.get(entry.matchId)) || null, accountId));
    const present = cashes.filter((cash) => cash !== null);
    const bestCash = present.length ? Math.max(...present) : null;
    return {
      rounds: history.length,
      wins,
      known: known.length,
      winRate: known.length ? Math.round((wins / known.length) * 100) : null,
      averagePlacement: placements.length ? placements.reduce((sum, placement) => sum + placement, 0) / placements.length : null,
      winStreak,
      cashTrend: [...cashes].reverse(),
      bestCash,
      bestIndex: bestCash === null ? -1 : cashes.indexOf(bestCash),
    };
  }

  type HistorySummary = ReturnType<typeof profileHistorySummary>;

  function summaryStripDisplay(summary: HistorySummary): { cells: readonly DisplayCell[]; points: number } {
    return {
      cells: [
        ["ROUNDS", String(summary.rounds), "g100"],
        ["WINS", summary.known ? `${summary.wins} · ${summary.winRate}%` : "-", summary.wins ? "green" : "g100"],
        ["AVG PLACE", summary.averagePlacement === null ? "-" : `#${summary.averagePlacement.toFixed(1)}`, "g100"],
        ["WIN STREAK", summary.winStreak ? String(summary.winStreak) : "-", summary.winStreak ? "green" : "g100"],
        ["BEST CASH", summary.bestCash === null ? "-" : formatHistoryMoney(summary.bestCash), "g100"],
      ],
      points: summary.cashTrend.filter((cash) => cash !== null).length,
    };
  }

  function historyTrendSVG(summary: HistorySummary, points: number) {
    return sparklineSVG(summary.cashTrend, { width: 168, height: 28, label: `Ending cash across your last ${points} recorded rounds, oldest to newest` });
  }

  function summaryStripHTML(summary: HistorySummary, display: ReturnType<typeof summaryStripDisplay>) {
    const trend = display.points >= 2
      ? `<div class="profile-history-trend"><span class="t-micro ink-3">ENDING CASH TREND</span>${historyTrendSVG(summary, display.points)}</div>`
      : "";
    return `<div class="profile-history-strip" role="group" aria-label="Round history summary">${display.cells.map(([label, value, tone]) => `<div class="profile-history-strip-cell"><span class="t-micro ink-3">${label}</span><strong class="t-label f14 ${tone}">${value}</strong></div>`).join("")}${trend}</div>`;
  }

  const RESULT_FILTERS = [["all", "ALL"], ["win", "WINS"], ["placed", "PLACED"], ["bankrupt", "BANKRUPT"]] as const;
  const historyFilters: HistoryFilters = { result: "all", board: "all", houseRules: false };

  function resultKind(outcome: string) {
    if (outcome === "WIN") return "win";
    if (outcome === "BANKRUPT") return "bankrupt";
    return outcome.startsWith("PLACED #") ? "placed" : "other";
  }

  function filterProfileHistory(history: readonly HistoryEntry[], accountId: AccountId, filters: HistoryFilters = historyFilters) {
    return history.filter((entry) => {
      if (filters.result !== "all" && resultKind(matchResult(entry, accountId)) !== filters.result) return false;
      if (filters.board !== "all" && boardOf(entry) !== filters.board) return false;
      return !filters.houseRules || hasHouseRules(entry);
    });
  }

  function profileHistoryCountLabel({ shown, saved, total, filtered }: { shown: number; saved: number; total: number; filtered: boolean }) {
    if (filtered) return `SHOWING ${shown} OF ${saved}`;
    return total > saved ? `${saved} OF ${total} ROUNDS LISTED` : `${saved} SAVED`;
  }

  function historyToolbarModel(history: readonly HistoryEntry[], hasRows: boolean): HistoryToolbar {
    const houseRuleRounds = history.filter(hasHouseRules).length;
    return {
      results: RESULT_FILTERS.map(([key, label]) => ({ id: `result:${key}`, label, pressed: historyFilters.result === key })),
      boards: [...new Set(history.map(boardOf).filter(Boolean))],
      selectedBoard: historyFilters.board,
      houseRules: houseRuleRounds ? { id: "houseRules", label: `HOUSE RULES · ${houseRuleRounds}`, pressed: historyFilters.houseRules } : null,
      bulk: hasRows,
    };
  }

  function historyToolbarHTML({ results, boards, selectedBoard, houseRules, bulk }: HistoryToolbar) {
    const filter = ({ id, label, pressed }: HistoryFilter) => `<button type="button" class="profile-history-filter${pressed ? " is-active" : ""}" aria-pressed="${pressed}" data-profile-history-filter="${id}">${label}</button>`;
    const board = boards.length > 1
      ? `<label class="profile-history-select"><span class="t-micro ink-3">BOARD</span><select data-profile-history-filter="board"><option value="all">ALL BOARDS</option>${boards.map((value) => `<option value="${esc(value)}"${selectedBoard === value ? " selected" : ""}>${esc(value.toUpperCase())}</option>`).join("")}</select></label>`
      : "";
    const buttons = bulk
      ? '<div class="profile-history-bulk"><button type="button" class="profile-history-filter" data-profile-history-bulk="expand">EXPAND ALL</button><button type="button" class="profile-history-filter" data-profile-history-bulk="collapse">COLLAPSE ALL</button></div>'
      : "";
    return `<div class="profile-history-toolbar"><div class="profile-history-filters" role="group" aria-label="Filter completed rounds">${results.map(filter).join("")}${board}${houseRules ? filter(houseRules) : ""}</div>${buttons}</div>`;
  }

  function indexOwnerRecords(account: HistoryAccount) {
    const ownerRecords = new Map<string, HistoryEntry>();
    for (const entry of isList(account.matchHistory) ? account.matchHistory : []) {
      if (typeof entry?.matchId === "string") ownerRecords.set(entry.matchId, entry);
    }
    return ownerRecords;
  }

  function prepareHistoryPanel(history: readonly HistoryEntry[], account: HistoryAccount) {
    const accountId = account.id;
    const ownerRecords = indexOwnerRecords(account);
    if (historyFilters.board !== "all" && !history.some((entry) => boardOf(entry) === historyFilters.board)) historyFilters.board = "all";
    const summary = profileHistorySummary(history, accountId, ownerRecords);
    const shown = filterProfileHistory(history, accountId);
    const filtered = shown.length !== history.length;
    const total = Math.max(history.length, Math.floor(Number(account.stats?.gamesPlayed) || 0));
    const rows = shown.map((entry) => {
      const index = history.indexOf(entry);
      return profileHistoryRowHTML(entry, index, history.length, { accountId, ownerRecord: (entry.matchId === undefined ? null : ownerRecords.get(entry.matchId)) || null, best: index === summary.bestIndex });
    }).join("");
    const count = profileHistoryCountLabel({ shown: shown.length, saved: history.length, total, filtered });
    const older = total > history.length ? " Older rounds still count toward your statistics but are no longer listed." : "";
    return {
      count, summary, display: summaryStripDisplay(summary), rows, showRows: shown.length > 0,
      toolbar: historyToolbarModel(history, shown.length > 0),
      note: "History is recorded when a server round finishes. Detailed participants, events, and economy results stay inside your private account record." + older,
    };
  }

  function historyPanelHTML(history: readonly HistoryEntry[], account: HistoryAccount) {
    const { count, summary, display, rows, showRows, toolbar, note } = prepareHistoryPanel(history, account);
    const list = showRows
      ? `<div class="profile-history-list">${rows}</div>`
      : '<div class="profile-history-empty" role="status"><p class="t-body ink-2">NO ROUNDS MATCH THESE FILTERS.</p><button type="button" class="btn-dark" data-profile-history-filter="clear"><span class="t-label f11">CLEAR FILTERS</span></button></div>';
    return `<section class="panel noise pad-16"><div class="section-title"><span data-sprite="diamond" data-size="3"></span><h2 class="t-section g300">Completed rounds</h2><span class="t-micro ink-3" role="status" aria-live="polite">${count}</span></div>${summaryStripHTML(summary, display)}${historyToolbarHTML(toolbar)}${list}<p class="t-micro ink-3 profile-history-note">${note}</p></section>`;
  }

  /** Filters live outside the markup so they survive every re-render, like the open rows. */
  function setProfileHistoryFilter(spec: unknown) {
    const text = String(spec);
    const split = text.indexOf(":");
    const key = split === -1 ? text : text.slice(0, split);
    const value = split === -1 ? "" : text.slice(split + 1);
    if (key === "result" && RESULT_FILTERS.some(([name]) => name === value)) historyFilters.result = value;
    else if (key === "board") historyFilters.board = value || "all";
    else if (key === "houseRules") historyFilters.houseRules = !historyFilters.houseRules;
    else if (key === "clear") Object.assign(historyFilters, { result: "all", board: "all", houseRules: false });
    else return false;
    renderProfileHistory();
    return true;
  }

  function setAllProfileHistoryRowsExpanded(expanded: boolean) {
    $("#profile-history-content")?.querySelectorAll<HTMLElement>("[data-profile-history-toggle]").forEach((toggle) => {
      if ((toggle.getAttribute("aria-expanded") === "true") !== expanded) setProfileHistoryExpanded(toggle, expanded);
    });
  }

  const FOCUS_ATTRIBUTES = ["data-profile-history-filter", "data-profile-history-bulk", "data-profile-history-toggle"] as const;
  type FocusTarget = { readonly attribute: typeof FOCUS_ATTRIBUTES[number]; readonly value: string };

  function historyFocusTarget(root: HTMLElement): FocusTarget | null {
    const active = host.getDocument()?.activeElement;
    if (!active || !root.contains(active)) return null;
    for (const attribute of FOCUS_ATTRIBUTES) {
      const value = active.getAttribute?.(attribute);
      if (value !== null && value !== undefined) return { attribute, value };
    }
    return null;
  }

  function restoreHistoryFocus(root: HTMLElement, target: FocusTarget | null) {
    if (!target) return;
    [...root.querySelectorAll<HTMLElement>(`[${target.attribute}]`)].find((candidate) => candidate.getAttribute(target.attribute) === target.value)?.focus({ preventScroll: true });
  }

  function subjectMatchRow(match: SubjectMatch): HistoryRound {
    const result = match.placement === 1 ? "WIN" : match.placement ? `PLACE ${match.placement}` : "MATCH";
    return {
      date: String(match.completedAt || "UNDATED").slice(0, 10), result,
      tone: match.placement === 1 ? "green" : "g100",
      description: `${match.players} PLAYERS · ${match.events} EVENTS`,
    };
  }

  function subjectMatchRowHTML(match: SubjectMatch) {
    const row = subjectMatchRow(match);
    return `<div class="player-profile-match"><span class="t-micro ink-3">${esc(row.date)}</span><strong class="t-label f11 ${row.tone}">${esc(row.result)}</strong><span class="t-micro ink-3">${esc(row.description)}</span></div>`;
  }

  let historyRenderRevision = 0;
  function renderAccountHistoryShell(root: HTMLElement, history: readonly HistoryEntry[], account: HistoryAccount) {
    const { count, summary, display, rows, showRows, toolbar, note } = prepareHistoryPanel(history, account);
    const showTrend = display.points >= 2;
    renderClientSlot("profileHistory", root, {
      revision: ++historyRenderRevision, kind: "account", count, note, showRows, toolbar,
      summary: { cells: display.cells, showTrend },
    });
    // These two leaves still belong to the existing renderer and chart lifecycle.
    // Owner-only records do not enter the React model or a public/profile lookup.
    const list = root.querySelector(".profile-history-list");
    if (list) list.innerHTML = rows;
    if (showTrend) root.querySelector(".profile-history-trend")?.insertAdjacentHTML("beforeend", historyTrendSVG(summary, display.points));
  }

  function renderComputerHistory(root: HTMLElement, matches: readonly SubjectMatch[], react: boolean) {
    if (react) {
      root.querySelectorAll<HTMLElement>(".profile-history-chart").forEach(disposeChart);
      renderClientSlot("profileHistory", root, { revision: ++historyRenderRevision, kind: "computer", matches: matches.map(subjectMatchRow) });
    } else root.innerHTML = matches.length ? matches.map(subjectMatchRowHTML).join("") : `<p class="t-body ink-3 social-empty">NO MATCHES YET.</p>`;
  }

  function renderProfileHistory() {
    const root = $("#profile-history-content");
    if (!root) return;
    const react = hasClientRenderer("profileHistory");
    if (state.profileSubject) {
      renderComputerHistory(root, state.profileSubject.matches, react);
      return;
    }
    const account = state.account?.account || null;
    const history = accountHistoryList(account);
    if (!account || !history.length) {
      openHistoryRows.clear();
      root.querySelectorAll<HTMLElement>(".profile-history-chart").forEach(disposeChart);
      if (react) renderClientSlot("profileHistory", root, { revision: ++historyRenderRevision, kind: "empty", message: emptyHistoryMessage(account) });
      else root.innerHTML = emptyHistoryPanelHTML(account);
      hydrateSprites(root);
      return;
    }
    const focus = historyFocusTarget(root);
    root.querySelectorAll<HTMLElement>(".profile-history-chart").forEach(disposeChart);
    if (react) renderAccountHistoryShell(root, history, account);
    else root.innerHTML = historyPanelHTML(history, account);
    restoreOpenHistoryRows(root);
    hydrateSprites(root);
    restoreHistoryFocus(root, focus);
  }

  function historyNetWorthChartSpec(record: OwnerRecord, accountId: AccountId): HistoryChartSpec | null {
    const rows = isList(record?.netWorthTimeline) ? record.netWorthTimeline : [];
    const participants = isList(record?.participants) ? record.participants : [];
    if (rows.length < 2 || !participants.length) return null;
    const seats = participants.slice(0, 6)
      .map((participant, index) => ({ participant, index }))
      .sort((a, b) => Number(b.participant?.accountId === accountId) - Number(a.participant?.accountId === accountId));
    return {
      kind: "line",
      unit: "dollars",
      title: "Net worth by round",
      labels: rows.map(netWorthRoundLabel),
      series: seats.map(({ participant, index }) => netWorthSeatSeries(participant, index, accountId, rows)),
    };
  }

  function historyWorthPanel(recordValue: OwnerRecord, accountId: AccountId) {
    const rows = recordValue?.netWorthTimeline;
    if (!recordValue || !isList(rows)) return '<p class="profile-history-worth-empty">NOT RECORDED</p>';
    const spec = historyNetWorthChartSpec(recordValue, accountId);
    if (!spec) return '<p class="profile-history-worth-empty">NOT ENOUGH ROUNDS TO CHART</p>';
    const last = rows[rows.length - 1];
    const final = spec.series.map((series) => {
      const seat = (recordValue.participants ?? []).findIndex((participant, index) => index < 6 && (participant?.accountId || `seat-${index}`) === series.id);
      const worth = isList(last?.worth) ? last.worth[seat] : null;
      return `${esc(series.name)} ${worth == null ? "-" : esc(formatHistoryMoney(worth))}`;
    }).join(" · ");
    return `<div class="profile-history-chart" data-profile-history-chart="${esc(recordValue.matchId)}"></div><p class="t-micro ink-3 profile-history-chart-note">FINAL NET WORTH · ${final}</p><p class="t-micro ink-3 profile-history-chart-note">NET WORTH = CASH + DEEDS + BUILDINGS − DEBTS · ONE POINT PER ROUND</p>`;
  }

  type HistoryDetailPanel = readonly [key: string, label: string, content: string];

  function historyDetailPanels(recordValue: OwnerRecord, accountId: AccountId, participant: HistoryParticipant | null): HistoryDetailPanel[] {
    const result = matchResult(recordValue, accountId);
    const summaryFields = historySummaryFields(recordValue, participant, result);
    const playerRows = historyPlayerRows(recordValue, accountId);
    const economyFields = historyEconomyFields(recordValue, participant, accountId);
    const events = historyEventList(recordValue);
    return [
      ["summary", "SUMMARY", `<dl class="profile-history-detail-grid">${summaryFields}</dl>`],
      ["players", "PLAYERS", `<ul class="profile-history-player-list">${playerRows}</ul>`],
      ["worth", "NET WORTH", historyWorthPanel(recordValue, accountId)],
      ["economy", "ECONOMY &amp; DEALS", `<dl class="profile-history-detail-grid">${economyFields}</dl>`],
      ["events", "EVENTS", `<div class="profile-history-event-list">${events}</div>`],
    ];
  }

  function historyDetailTabButtons(panels: readonly HistoryDetailPanel[], detailId: string) {
    const buttons = panels.map(([key, label], index) => `<button type="button" role="tab" id="${detailId}-tab-${key}" aria-selected="${index === 0}" aria-controls="${detailId}-panel-${key}" tabindex="${index === 0 ? "0" : "-1"}" data-profile-history-detail-tab="${key}">${label}</button>`).join("");
    return buttons;
  }

  function historyDetailTabContents(panels: readonly HistoryDetailPanel[], detailId: string) {
    const contents = panels.map(([key, , content], index) => `<section role="tabpanel" id="${detailId}-panel-${key}" aria-labelledby="${detailId}-tab-${key}" tabindex="0"${index ? " hidden" : ""}>${content}</section>`).join("");
    return contents;
  }

  function ownerDetailsPanels(recordValue: OwnerRecord, accountId: AccountId, detailId: string) {
    const participant = ownParticipantResult(recordValue, accountId);
    const panels = historyDetailPanels(recordValue, accountId, participant);
    const buttons = historyDetailTabButtons(panels, detailId);
    const contents = historyDetailTabContents(panels, detailId);
    const source = recordValue ? "owner" : "unavailable";
    return `<div class="profile-history-details" id="${detailId}" data-profile-detail-source="${source}" hidden><div class="profile-history-detail-tabs" role="tablist" aria-label="Match details">${buttons}</div><div class="profile-detail-scroll" tabindex="0" aria-label="Scrollable match details">${contents}</div></div>`;
  }

  /** One labelled column of the collapsed row; a missing value reads as a dash but stays announced. */
  function historyStat(label: string, value: RecordedNumber) {
    const shown = value == null ? '-<span class="sr-only">NOT RECORDED</span>' : esc(value);
    return `<span class="profile-history-stat"><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${shown}</strong></span>`;
  }

  /** Ending cash only comes from the owner's private record, never from the public summary row. */
  function ownerCashValue(ownerRecord: OwnerRecord, accountId: AccountId) {
    const cash = ownParticipant(ownerRecord || {}, accountId)?.endingCash;
    const number = cash == null ? null : Number(cash);
    return number !== null && Number.isFinite(number) ? number : null;
  }

  function ownerEndingCash(ownerRecord: OwnerRecord, accountId: AccountId) {
    const value = ownerCashValue(ownerRecord, accountId);
    return value === null ? null : formatHistoryMoney(value);
  }

  const STANDARD_BOARD = "standard-40";

  function boardOf(entry: OwnerRecord) {
    return typeof entry?.boardVariant === "string" ? entry.boardVariant : "";
  }

  function hasHouseRules(entry: OwnerRecord) {
    return Array.isArray(entry?.rulesetOverrides) && entry.rulesetOverrides.length > 0;
  }

  /** Small tags under the date: only what differs from a plain standard round, plus the best-cash round. */
  function historyChips(entry: HistoryEntry, best: boolean) {
    const chips = [];
    if (best) chips.push('<span class="profile-history-chip is-best">BEST CASH</span>');
    if (hasHouseRules(entry)) chips.push('<span class="profile-history-chip">HOUSE RULES</span>');
    const board = boardOf(entry);
    if (board && board !== STANDARD_BOARD) chips.push(`<span class="profile-history-chip">${esc(board.toUpperCase())}</span>`);
    return chips.join("");
  }

  function toggleHistoryRow(toggle: HTMLElement) {
    const scrollContainer = toggle.closest("#view-profile")?.querySelector(".profile-main");
    const scrollTop = scrollContainer?.scrollTop ?? 0;
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    if (!setProfileHistoryExpanded(toggle, expanded)) return;
    toggle.focus({ preventScroll: true });
    if (scrollContainer) scrollContainer.scrollTop = scrollTop;
  }

  function onProfileHistoryClick(event: Event) {
    if (!(event.target instanceof Element)) return;
    const filter = event.target.closest<HTMLElement>("[data-profile-history-filter]");
    if (filter && filter.tagName !== "SELECT") {
      setProfileHistoryFilter(filter.getAttribute("data-profile-history-filter"));
      return;
    }
    const bulk = event.target.closest<HTMLElement>("[data-profile-history-bulk]");
    if (bulk) {
      setAllProfileHistoryRowsExpanded(bulk.getAttribute("data-profile-history-bulk") === "expand");
      return;
    }
    const toggle = event.target.closest<HTMLElement>("[data-profile-history-toggle]");
    if (toggle) {
      toggleHistoryRow(toggle);
      return;
    }

    const tab = event.target.closest<HTMLElement>("[data-profile-history-detail-tab]");
    if (!tab || !tab.closest(".profile-history-details")) return;
    selectProfileHistoryDetailTab(tab);
    tab.focus({ preventScroll: true });
  }

  function onProfileHistoryKeydown(event: KeyboardEvent) {
    if (!(event.target instanceof Element) || !(event.currentTarget instanceof HTMLElement)) return;
    const detailTablist = event.target.closest<HTMLElement>(".profile-history-detail-tabs");
    if (detailTablist) {
      focusProfileTabWithKey(event, detailTablist, "[data-profile-history-detail-tab]");
      return;
    }
    const row = event.target.closest<HTMLElement>(".profile-history-toggle");
    if (!row) return;
    // Up/Down walk the round list; Home/End jump to its ends. Past either end the key keeps its normal scroll.
    const toggles = [...event.currentTarget.querySelectorAll<HTMLElement>(".profile-history-toggle")];
    const at = toggles.indexOf(row);
    const neighbors: Readonly<Record<string, HTMLElement | undefined>> = { ArrowDown: toggles[at + 1], ArrowUp: toggles[at - 1], Home: toggles[0], End: toggles[toggles.length - 1] };
    const target = neighbors[event.key];
    if (!target) return;
    event.preventDefault();
    target.focus();
  }

  function onProfileHistoryChange(event: Event) {
    if (!(event.target instanceof Element)) return;
    const select = event.target.closest<HTMLSelectElement>("select[data-profile-history-filter]");
    if (select) setProfileHistoryFilter(`${select.getAttribute("data-profile-history-filter")}:${select.value}`);
  }

  function bindProfileHistoryControls() {
    const root = $("#profile-history-content");
    root?.addEventListener("click", onProfileHistoryClick);
    root?.addEventListener("keydown", onProfileHistoryKeydown);
    root?.addEventListener("change", onProfileHistoryChange);
  }

  return {
    deedCount, profileHistoryToggleAccessibleName, safeId, ownParticipantResult, matchResult,
    formatDuration, placementLabel, historySummaryFields, historyPlayerRows, historyEconomyFields,
    historyEventList, netWorthRoundLabel, netWorthSeatSeries, profileHistoryRowHTML,
    syncHistoryChart, setProfileHistoryExpanded, selectProfileHistoryDetailTab, restoreOpenHistoryRows,
    profileHistorySummary, filterProfileHistory, profileHistoryCountLabel, historyPanelHTML,
    setProfileHistoryFilter, setAllProfileHistoryRowsExpanded, restoreHistoryFocus, renderProfileHistory,
    historyNetWorthChartSpec, ownerDetailsPanels, historyStat, ownerCashValue, ownerEndingCash,
    boardOf, hasHouseRules, historyChips, bindProfileHistoryControls,
  };
}
