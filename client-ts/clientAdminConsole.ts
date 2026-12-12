import { fetchOps, postMaintenance, postLockout } from './clientAdminOps.js';
import { createAdminReports, refreshScrollCues } from './typed-client/desktop/adminReportController.js';
import { createAdminReleaseController } from './typed-client/desktop/adminReleaseController.js';

export { refreshScrollCues } from './typed-client/desktop/adminReportController.js';

type ReportFactory = typeof import('../client-v2/src/desktop/adminReportController.js').createAdminReports;
type ReleaseFactory = typeof import('../client-v2/src/desktop/adminReleaseController.js').createAdminReleaseController;
type ReportsHost = Parameters<ReportFactory>[0];
type ReleaseHost = Parameters<ReleaseFactory>[0];

// The runtime imports keep their established browser URLs; their contracts are
// the same checked sources used to emit those report and release factories.
const buildReports = createAdminReports as ReportFactory;
const buildRelease = createAdminReleaseController as ReleaseFactory;

interface AdminConsoleOptions {
  root?: ParentNode;
  fetcher?: ReportsHost['fetcher'];
  announce?: ReleaseHost['announce'];
  setFreshness?: ReportsHost['setFreshness'];
  getRange?: ReportsHost['getRange'];
  isViewShown?: ReportsHost['isViewShown'];
  isDocumentHidden?: ReportsHost['isDocumentHidden'];
  confirm?: ReleaseHost['confirm'] | null;
  pollMs?: number;
  clock?: ReleaseHost['clock'];
  countdownTickMs?: number;
}

// Operator panels backed by /admin/ops/*: health verdict (Status), live rooms, bot usage,
// the change log and the release control. The shell (clientAnalytics.js) picks the shown
// section. This controller owns requests, polling, empty and error states, and teardown.

const ROOMS_POLL_MS = 15000;
const COUNTDOWN_TICK_MS = 1000;

export function createAdminOpsController({
  root = globalThis.document,
  fetcher,
  announce = () => {},
  setFreshness = () => {},
  getRange = () => 'day',
  isViewShown = () => true,
  isDocumentHidden = () => Boolean(globalThis.document?.hidden),
  confirm = null,
  pollMs = ROOMS_POLL_MS,
  clock = () => Date.now(),
  countdownTickMs = COUNTDOWN_TICK_MS,
}: AdminConsoleOptions = {}) {
  let activeTab: string | null = null;
  let destroyed = false;
  const cleanups: Array<() => void> = [];

  const reports = buildReports({
    root, fetchOps, fetcher, pollMs, getRange, isViewShown, isDocumentHidden, setFreshness,
    getActiveTab: () => activeTab,
    isDestroyed: () => destroyed,
  });
  const { chip, load, loadHealth, loadRooms, loadBots, loadAudit, stopPolling, schedulePoll, cancelAll, onVisibility } = reports;

  const release = buildRelease({
    root, fetcher, clock, countdownTickMs, announce, chip, postMaintenance, postLockout,
    getActiveTab: () => activeTab,
    isDestroyed: () => destroyed,
    getMode: () => reports.getStatus()?.maintenance.mode,
    readStatus: (onModel, retry) => load('release', 'status', 'control', { retry, onModel }),
    readAudit: () => loadAudit('release'),
    confirm: confirm || (async options => { const surfaces = await import('./clientSurfaces.js'); surfaces.openConfirmModal(options); }),
  });

  // ---- Lifecycle ---------------------------------------------------------------
  function show(tab: string) {
    if (destroyed) return;
    const previous = activeTab;
    activeTab = tab;
    stopPolling();
    if (tab !== 'release') release.stopCountdown();
    if (previous && previous !== tab) cancelAll();
    if (tab === 'status') void loadHealth();
    else if (tab === 'rooms') { void loadRooms().then(schedulePoll); }
    else if (tab === 'bots') { void loadBots(); void loadAudit('bots'); }
    else if (tab === 'release') { void release.loadRelease(); void loadAudit('release'); }
    refreshScrollCues(root);
  }

  function refresh() { if (activeTab) show(activeTab); }

  function hide() { activeTab = null; stopPolling(); release.stopCountdown(); cancelAll(); }

  function listen(target: EventTarget | null | undefined, event: string, handler: EventListener) {
    target?.addEventListener?.(event, handler);
    cleanups.push(() => target?.removeEventListener?.(event, handler));
  }

  listen(globalThis.document, 'visibilitychange', onVisibility);
  // A provider change (save, test, activate) is written to the log; show it without a reload.
  listen(globalThis.document, 'poorup-admin-audit-stale', () => { if (activeTab === 'bots') void loadAudit('bots'); });

  function destroy() {
    destroyed = true;
    stopPolling();
    release.destroy();
    cancelAll();
    cleanups.splice(0).forEach(remove => remove());
  }

  return Object.freeze({ show, hide, refresh, destroy, get activeTab() { return activeTab; } });
}
