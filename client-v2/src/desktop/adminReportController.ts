// Read-only operator reports and their shared request generation. Mutation
// handlers continue to call the same read-back seam after the server responds.
import { setSectionState, setSectionFailure, syncScrollCue, isUnauthorizedStatus } from "./adminPanelState.js";
import { healthMarkup, roomsMarkup, botsMarkup, auditMarkup, auditHealthMarkup, formatClock } from "./adminReportMarkup.js";
import type { AdminReportModels } from "./adminReportModel.js";

type Kind = keyof AdminReportModels;
type ReportKey = Kind | "health" | "release" | "audit-bots" | "audit-release";
type Fetcher = (path: string, init?: RequestInit) => unknown;
export type AdminFreshness = (text: string, tone?: string, title?: string) => void;

interface ReportOptions<K extends Kind> {
  retry(): void;
  onModel(model: AdminReportModels[K]): void;
  isEmpty?(model: AdminReportModels[K]): boolean;
  emptyText?: string;
  silent?: boolean;
  extra?: { range?: string };
}

interface ReadFailure { readonly ok: false; readonly status: number; readonly aborted?: boolean }
interface ReadSuccess<K extends Kind> { readonly ok: true; readonly status: number; readonly model: AdminReportModels[K] }
interface AdminReportsHost {
  readonly root: ParentNode;
  readonly fetcher?: Fetcher;
  readonly pollMs: number;
  fetchOps<K extends Kind>(kind: K, options: { signal?: AbortSignal; fetcher?: Fetcher; range?: string }): Promise<ReadFailure | ReadSuccess<K>>;
  getRange(): string;
  getActiveTab(): string | null;
  isViewShown(): boolean;
  isDocumentHidden(): boolean;
  isDestroyed(): boolean;
  setFreshness: AdminFreshness;
}

const CHIP_TABS = ["rooms", "bots", "release"];

function find(root: ParentNode | null | undefined, selector: string) {
  return root?.querySelector?.<HTMLElement>(selector) || null;
}

export function refreshScrollCues(root: ParentNode | null | undefined) {
  root?.querySelectorAll?.("[data-scroll-cue]")?.forEach(syncScrollCue);
}

export function createAdminReports(host: AdminReportsHost) {
  const { root, pollMs, fetcher } = host;
  const generations = new Map<ReportKey, number>();
  const aborts = new Map<ReportKey, AbortController | null>();
  const models: Partial<AdminReportModels> = {};
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const section = (name: string) => find(root, `[data-section="${name}"]`);
  const body = (name: string) => find(section(name), "[data-section-body]");

  function chip(text: string, tone = "muted", title = "") {
    if (CHIP_TABS.some(tab => tab === host.getActiveTab())) host.setFreshness(text, tone, title);
  }

  function begin(key: ReportKey) {
    const generation = (generations.get(key) || 0) + 1;
    generations.set(key, generation);
    aborts.get(key)?.abort();
    const abort = typeof AbortController === "function" ? new AbortController() : null;
    aborts.set(key, abort);
    return { generation, signal: abort?.signal };
  }

  function cancelAll() {
    for (const [key, abort] of aborts) {
      generations.set(key, (generations.get(key) || 0) + 1);
      abort?.abort();
      aborts.set(key, null);
    }
  }

  async function load<K extends Kind>(key: ReportKey, kind: K, sectionName: string, {
    retry, onModel, isEmpty = () => false, emptyText, silent = false, extra = {},
  }: ReportOptions<K>) {
    const { generation, signal } = begin(key);
    if (!silent) setSectionState(section(sectionName), "loading", { message: "LOADING…" });
    const result = await host.fetchOps(kind, { signal, fetcher, ...extra });
    if (!result.ok && result.aborted) return null;
    if (host.isDestroyed() || generations.get(key) !== generation) return null;
    if (!result.ok) {
      setSectionFailure(section(sectionName), result.status, retry);
      refreshScrollCues(root);
      return { failed: true as const, status: result.status };
    }
    models[kind] = result.model;
    if (isEmpty(result.model)) {
      onModel(result.model);
      setSectionState(section(sectionName), "empty", { message: emptyText });
    } else {
      onModel(result.model);
      setSectionState(section(sectionName), "ready");
    }
    refreshScrollCues(root);
    return { failed: false as const, model: result.model };
  }

  async function loadHealth({ silent = false } = {}) {
    await load("health", "status", "health", {
      retry: () => { void loadHealth(); },
      silent,
      onModel: model => { const target = body("health"); if (target) target.innerHTML = healthMarkup(model); },
    });
    // The chart already explains access refusal; don't repeat it in the health line.
    const unauthorized = section("health")?.getAttribute("data-section-kind") === "unauthorized";
    section("health")?.classList.toggle("is-hidden", unauthorized);
  }

  function renderRooms(model: AdminReportModels["rooms"]) {
    const view = roomsMarkup(model);
    const totals = find(root, "[data-rooms-totals]");
    const table = find(root, "[data-rooms-table]");
    const note = find(root, "[data-rooms-note]");
    if (totals) totals.innerHTML = view.totals;
    if (table) table.innerHTML = view.count ? view.table : "";
    find(root, "[data-rooms-empty]")?.classList.toggle("is-hidden", view.count > 0);
    find(root, "[data-rooms-scroll]")?.classList.toggle("is-hidden", view.count === 0);
    if (note) note.textContent = view.count ? `NEWEST FIRST · REFRESHES EVERY ${Math.round(pollMs / 1000)}S` : "";
  }

  async function loadRooms({ silent = false } = {}) {
    const outcome = await load("rooms", "rooms", "rooms", {
      retry: () => { void loadRooms(); }, silent, onModel: renderRooms,
    });
    if (!outcome) return;
    if (outcome.failed) chip(isUnauthorizedStatus(outcome.status) ? "ADMIN ACCESS REQUIRED" : "ROOMS UNAVAILABLE · RETRY", "warning");
    else chip(`LIVE · ${formatClock(outcome.model.generatedAt)}`, "green", outcome.model.generatedAt);
  }

  function stopPolling() {
    if (pollTimer === null) return;
    clearTimeout(pollTimer);
    pollTimer = null;
  }

  // While the view is out of sight, the timer may tick but the request cannot.
  function schedulePoll() {
    stopPolling();
    if (host.isDestroyed() || host.getActiveTab() !== "rooms" || host.isDocumentHidden()) return;
    pollTimer = setTimeout(async () => {
      pollTimer = null;
      if (host.isDestroyed() || host.getActiveTab() !== "rooms") return;
      if (host.isViewShown() && !host.isDocumentHidden()) await loadRooms({ silent: true });
      schedulePoll();
    }, pollMs);
    if (typeof pollTimer === "object") pollTimer?.unref?.();
  }

  async function loadBots() {
    const outcome = await load("bots", "bots", "usage", {
      retry: () => { void loadBots(); },
      extra: { range: host.getRange() },
      onModel: model => { const target = find(root, "[data-bots-line]"); if (target) target.innerHTML = botsMarkup(model).line; },
    });
    if (!outcome) return;
    if (outcome.failed) chip(isUnauthorizedStatus(outcome.status) ? "ADMIN ACCESS REQUIRED" : "BOT USAGE UNAVAILABLE · RETRY", "warning");
    else chip(`SYNCED · ${formatClock(outcome.model.generatedAt)}`, "green", outcome.model.generatedAt);
  }

  async function loadAudit(tab: "bots" | "release") {
    const area = tab === "release" ? "release" : "provider";
    const name = `log-${tab}`;
    const entries = (model: AdminReportModels["audit"]) => model.entries.filter(entry => entry.area === area);
    await load(`audit-${tab}`, "audit", name, {
      retry: () => { void loadAudit(tab); },
      isEmpty: model => entries(model).length === 0,
      emptyText: area === "release" ? "NO RELEASE CHANGES RECORDED" : "NO PROVIDER CHANGES RECORDED",
      onModel: model => {
        const target = find(body(name), "[data-clear]");
        if (target) target.innerHTML = auditHealthMarkup(model.health) + auditMarkup(entries(model));
      },
    });
  }

  function onVisibility() {
    if (host.isDocumentHidden()) {
      stopPolling();
      aborts.get("rooms")?.abort();
      return;
    }
    if (host.getActiveTab() === "rooms") void loadRooms({ silent: true }).then(schedulePoll);
  }

  return { chip, load, loadHealth, loadRooms, loadBots, loadAudit, stopPolling, schedulePoll, cancelAll, onVisibility, getStatus: () => models.status };
}
