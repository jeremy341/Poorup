// Profile history state, presentation, and event delegation shared by the
// stock client and the React shell. Owner records stay in this controller:
// only display summaries and controls cross into the React view model.
import { focusProfileTabWithKey } from "./profileTabKeys.js";
function isList(value) {
    return Array.isArray(value);
}
function cleanHistory(entries) {
    return entries.filter((entry) => entry && typeof entry === "object").slice(0, 50);
}
export function accountHistoryList(account) {
    const matchHistory = isList(account?.matchHistory) ? account.matchHistory : null;
    if (matchHistory && matchHistory.length)
        return cleanHistory(matchHistory);
    if (isList(account?.history))
        return cleanHistory(account.history);
    return [];
}
export function ownParticipant(entry, accountId) {
    if (!isList(entry.participants))
        return null;
    return entry.participants.find((item) => item.accountId === accountId) || null;
}
export function categoricalOutcome(entry, accountId) {
    const participant = ownParticipant(entry, accountId);
    if (participant?.bankrupt === true)
        return "BANKRUPT";
    if (entry.bankrupt === true)
        return "BANKRUPT";
    const placementOutcomeValue = placementOutcome(participant, entry);
    if (placementOutcomeValue)
        return placementOutcomeValue;
    return fallbackOutcome(entry);
}
function placementOutcome(participant, entry) {
    const placement = Number(participant?.finalPlacement ?? entry.finalPlacement);
    if (!Number.isInteger(placement) || placement <= 0)
        return "";
    if (placement === 1)
        return "WIN";
    return `PLACED #${placement}`;
}
function fallbackOutcome(entry) {
    const result = String(entry.result || "").toUpperCase();
    if (result === "WIN")
        return "WIN";
    if (entry.won === true)
        return "WIN";
    if (result === "ROUND")
        return "ROUND COMPLETE";
    if (entry.won === false)
        return "ROUND COMPLETE";
    return "NOT RECORDED";
}
export function createProfileHistory(host) {
    const { state, escape: esc, hydrateSprites, hasClientRenderer, renderClientSlot, formatHistoryDate, formatHistoryDateTime, formatHistoryMoney, formatSignedMoney, sparklineSVG, mountChart, disposeChart, isChartMounted, } = host;
    const $ = (selector) => host.getDocument().querySelector(selector);
    function listSize(list, fallback) {
        if (Array.isArray(list))
            return list.length;
        return fallback;
    }
    function deedCount(participant, entry) {
        if (participant?.propertyCount != null)
            return participant.propertyCount;
        if (entry.properties != null)
            return entry.properties;
        return null;
    }
    function profileHistoryToggleAccessibleName(currentName, expanded) {
        const name = String(currentName || "");
        const action = expanded ? "Hide details" : "Show details";
        return /^(Show|Hide) details/.test(name)
            ? name.replace(/^(Show|Hide) details/, action)
            : `${action} for match`;
    }
    function safeId(value) {
        return String(value || "").replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
    }
    function recordedText(recordValue, key, format = String) {
        if (!recordValue || !Object.prototype.hasOwnProperty.call(recordValue, key) || recordValue[key] == null)
            return "NOT RECORDED";
        return format(recordValue[key]);
    }
    function detailField(label, value, tone = "g100") {
        return `<div class="profile-history-detail-field"><dt class="t-micro ink-3">${label}</dt><dd class="t-label f12 ${tone}">${value}</dd></div>`;
    }
    function ownParticipantResult(recordValue, accountId) {
        return ownParticipant(recordValue || {}, accountId);
    }
    function matchResult(recordValue, accountId) {
        if (!recordValue)
            return "NOT RECORDED";
        return categoricalOutcome(recordValue, accountId);
    }
    function formatDuration(value) {
        const seconds = Math.max(0, Math.floor(Number(value) || 0));
        if (!seconds)
            return "0:00";
        return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    }
    function resultTone(result) {
        if (result === "WIN")
            return "green";
        if (result === "BANKRUPT")
            return "red";
        return "g100";
    }
    function placementLabel(recordValue, participant) {
        const placement = participant?.finalPlacement ?? recordValue?.finalPlacement;
        if (placement == null)
            return "NOT RECORDED";
        const participants = recordValue?.participants;
        const field = isList(participants) && participants.length ? ` OF ${participants.length}` : "";
        return `#${esc(placement)}${field}`;
    }
    function rulesLabel(recordValue) {
        const overrides = recordValue?.rulesetOverrides;
        if (!isList(overrides))
            return "NOT RECORDED";
        return overrides.length ? `${overrides.length} HOUSE RULE${overrides.length === 1 ? "" : "S"}` : "STANDARD RULES";
    }
    function historySummaryFields(recordValue, participant, result) {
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
    function placementRank(player) {
        const placement = Number(player?.finalPlacement);
        return Number.isInteger(placement) && placement > 0 ? placement : Infinity;
    }
    function byPlacement(a, b) {
        const left = placementRank(a);
        const right = placementRank(b);
        return left === right ? 0 : left - right;
    }
    function historyPlayerTags(player, you) {
        const youTag = you ? '<em class="profile-history-tag is-you">YOU</em>' : "";
        const bankruptTag = player.bankrupt === true ? '<em class="profile-history-tag is-bankrupt">BANKRUPT</em>' : "";
        return youTag + bankruptTag;
    }
    function historyPlayerRow(player, accountId) {
        const you = accountId != null && player.accountId === accountId;
        const rank = player.finalPlacement == null ? "NOT RECORDED" : `#${esc(player.finalPlacement)}`;
        const cash = player.endingCash == null ? "-" : esc(formatHistoryMoney(player.endingCash, "-"));
        const deeds = player.propertyCount == null ? "-" : `${esc(player.propertyCount)} ${Number(player.propertyCount) === 1 ? "DEED" : "DEEDS"}`;
        return `<li class="profile-history-player${you ? " is-you" : ""}"><strong class="profile-history-player-rank t-label f12">${rank}</strong><span class="profile-history-player-name t-label f12">${esc(player.displayNameAtMatch || "PLAYER")}${historyPlayerTags(player, you)}</span><span class="profile-history-player-cash t-label f12">${cash}</span><span class="profile-history-player-deeds t-micro ink-3">${deeds}</span></li>`;
    }
    function historyPlayerRows(recordValue, accountId) {
        const participants = recordValue?.participants;
        if (!isList(participants) || !participants.length)
            return "<li>NOT RECORDED</li>";
        return [...participants].sort(byPlacement).map((player) => historyPlayerRow(player, accountId)).join("");
    }
    function netField(label, list, accountId) {
        const entry = (isList(list) ? list : []).find((item) => item?.accountId === accountId);
        const net = Number(entry?.net);
        if (!entry || entry.net == null || !Number.isFinite(net))
            return detailField(label, "NOT RECORDED");
        return detailField(label, esc(formatSignedMoney(net)), net > 0 ? "green" : net < 0 ? "red" : "g100");
    }
    function historyEconomyFields(recordValue, participant, accountId) {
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
    function historyPropertyCount(participant) {
        const propertyCount = participant?.propertyCount ?? participant?.properties;
        if (propertyCount == null)
            return "NOT RECORDED";
        return esc(propertyCount);
    }
    function historyEventList(recordValue) {
        const events = recordValue?.globalEvents;
        if (!isList(events))
            return "<p>NOT RECORDED</p>";
        if (!events.length)
            return "<p>NO GLOBAL EVENTS THIS ROUND</p>";
        return `<ul>${events.map((event) => `<li>${esc(historyEventName(event))}</li>`).join("")}</ul>`;
    }
    function historyEventName(event) {
        if (typeof event === "string")
            return event;
        if (event?.name)
            return event.name;
        if (event?.title)
            return event.title;
        return "EVENT";
    }
    function netWorthRoundLabel(row) {
        return `R${Math.max(0, Math.floor(Number(row?.round) || 0))}`;
    }
    function netWorthSeatSeries(participant, index, accountId, rows) {
        const isYou = participant?.accountId === accountId;
        return {
            id: participant?.accountId || `seat-${index}`,
            name: `${participant?.displayNameAtMatch || "PLAYER"}${isYou ? " (you)" : ""}`,
            values: rows.map((row) => (isList(row?.worth) ? row.worth[index] : null)),
        };
    }
    /** Net worth per round as a multi-line chart spec: you first (solid, primary), then the other seats. */
    function profileHistoryRowHTML(entry, index, total, context = {}) {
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
    const openHistoryRows = new Map();
    /** Charts exist only while their tab is showing: hidden panels have no width, and each mount owns an observer. */
    function syncHistoryChart(row) {
        const host = row?.querySelector(".profile-history-chart");
        if (!host)
            return;
        if (host.closest("[hidden]")) {
            disposeChart(host);
            return;
        }
        if (isChartMounted(host))
            return;
        const account = state.account?.account;
        const record = (isList(account?.matchHistory) ? account.matchHistory : []).find((entry) => entry?.matchId === host.dataset.profileHistoryChart);
        const spec = historyNetWorthChartSpec(record, account?.id);
        if (spec)
            mountChart(host, spec, { label: spec.title });
    }
    function setProfileHistoryExpanded(toggle, expanded) {
        const document = host.getDocument();
        const id = toggle.getAttribute("aria-controls");
        const details = id ? document.getElementById(id) : null;
        if (!details)
            return false;
        toggle.setAttribute("aria-expanded", String(expanded));
        toggle.setAttribute("aria-label", profileHistoryToggleAccessibleName(toggle.getAttribute("aria-label"), expanded));
        toggle.querySelector("[aria-hidden='true']")?.replaceChildren(document.createTextNode(expanded ? "DETAILS −" : "DETAILS +"));
        details.hidden = !expanded;
        const matchId = toggle.dataset.profileHistoryToggle;
        if (matchId !== undefined) {
            if (!expanded)
                openHistoryRows.delete(matchId);
            else if (!openHistoryRows.has(matchId))
                openHistoryRows.set(matchId, "summary");
        }
        syncHistoryChart(toggle.closest("[data-profile-history-row]"));
        return true;
    }
    function selectProfileHistoryDetailTab(tab) {
        const details = tab.closest(".profile-history-details");
        if (!details)
            return;
        const selected = tab.getAttribute("aria-controls");
        details.querySelectorAll("[data-profile-history-detail-tab]").forEach((button) => {
            const active = button === tab;
            button.setAttribute("aria-selected", String(active));
            button.tabIndex = active ? 0 : -1;
        });
        details.querySelectorAll("[role='tabpanel']").forEach((panel) => {
            panel.hidden = panel.id !== selected;
        });
        const row = tab.closest("[data-profile-history-row]");
        const matchId = row?.dataset.profileHistoryRow;
        const tabKey = tab.dataset.profileHistoryDetailTab;
        if (matchId !== undefined && tabKey !== undefined)
            openHistoryRows.set(matchId, tabKey);
        syncHistoryChart(row);
    }
    function restoreOpenHistoryRows(root) {
        const rows = [...root.querySelectorAll("[data-profile-history-row]")];
        for (const [matchId, tabKey] of [...openHistoryRows]) {
            const row = rows.find((candidate) => candidate.dataset.profileHistoryRow === matchId);
            const toggle = row?.querySelector("[data-profile-history-toggle]");
            if (!row || !toggle || !setProfileHistoryExpanded(toggle, true)) {
                openHistoryRows.delete(matchId);
                continue;
            }
            const tab = [...row.querySelectorAll("[data-profile-history-detail-tab]")].find((button) => button.dataset.profileHistoryDetailTab === tabKey);
            if (tab)
                selectProfileHistoryDetailTab(tab);
        }
    }
    function emptyHistoryMessage(account) {
        return account
            ? "NO COMPLETED ROUNDS YET. YOUR FIRST FINISH WILL APPEAR HERE."
            : "SIGN IN TO KEEP A SERVER-SYNCED ROUND HISTORY.";
    }
    function emptyHistoryPanelHTML(account) {
        const message = emptyHistoryMessage(account);
        return `<section class="panel noise pad-16 profile-empty-panel"><div class="section-title"><span data-sprite="diamond" data-size="3"></span><h2 class="t-section g300">Completed rounds</h2></div><p class="t-body ink-2">${message}</p><p class="t-micro ink-3">Only completed server rounds appear here. Guest play remains available without an account.</p></section>`;
    }
    /* ---------- summary strip, filters, count ---------- */
    function placementNumber(entry, accountId) {
        const placement = Number(ownParticipant(entry, accountId)?.finalPlacement ?? entry.finalPlacement);
        return Number.isInteger(placement) && placement > 0 ? placement : null;
    }
    /** Record-level numbers for the strip above the list. `cashTrend` runs oldest to newest. */
    function profileHistorySummary(history, accountId, ownerRecords = new Map()) {
        const outcomes = history.map((entry) => matchResult(entry, accountId));
        const known = outcomes.filter((outcome) => outcome === "WIN" || outcome === "BANKRUPT" || outcome.startsWith("PLACED #"));
        const wins = outcomes.filter((outcome) => outcome === "WIN").length;
        const placements = history.map((entry) => placementNumber(entry, accountId)).filter((placement) => placement !== null);
        let winStreak = 0;
        for (const outcome of outcomes) {
            if (outcome !== "WIN")
                break;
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
    function summaryStripDisplay(summary) {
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
    function historyTrendSVG(summary, points) {
        return sparklineSVG(summary.cashTrend, { width: 168, height: 28, label: `Ending cash across your last ${points} recorded rounds, oldest to newest` });
    }
    function summaryStripHTML(summary, display) {
        const trend = display.points >= 2
            ? `<div class="profile-history-trend"><span class="t-micro ink-3">ENDING CASH TREND</span>${historyTrendSVG(summary, display.points)}</div>`
            : "";
        return `<div class="profile-history-strip" role="group" aria-label="Round history summary">${display.cells.map(([label, value, tone]) => `<div class="profile-history-strip-cell"><span class="t-micro ink-3">${label}</span><strong class="t-label f14 ${tone}">${value}</strong></div>`).join("")}${trend}</div>`;
    }
    const RESULT_FILTERS = [["all", "ALL"], ["win", "WINS"], ["placed", "PLACED"], ["bankrupt", "BANKRUPT"]];
    const historyFilters = { result: "all", board: "all", houseRules: false };
    function resultKind(outcome) {
        if (outcome === "WIN")
            return "win";
        if (outcome === "BANKRUPT")
            return "bankrupt";
        return outcome.startsWith("PLACED #") ? "placed" : "other";
    }
    function filterProfileHistory(history, accountId, filters = historyFilters) {
        return history.filter((entry) => {
            if (filters.result !== "all" && resultKind(matchResult(entry, accountId)) !== filters.result)
                return false;
            if (filters.board !== "all" && boardOf(entry) !== filters.board)
                return false;
            return !filters.houseRules || hasHouseRules(entry);
        });
    }
    function profileHistoryCountLabel({ shown, saved, total, filtered }) {
        if (filtered)
            return `SHOWING ${shown} OF ${saved}`;
        return total > saved ? `${saved} OF ${total} ROUNDS LISTED` : `${saved} SAVED`;
    }
    function historyToolbarModel(history, hasRows) {
        const houseRuleRounds = history.filter(hasHouseRules).length;
        return {
            results: RESULT_FILTERS.map(([key, label]) => ({ id: `result:${key}`, label, pressed: historyFilters.result === key })),
            boards: [...new Set(history.map(boardOf).filter(Boolean))],
            selectedBoard: historyFilters.board,
            houseRules: houseRuleRounds ? { id: "houseRules", label: `HOUSE RULES · ${houseRuleRounds}`, pressed: historyFilters.houseRules } : null,
            bulk: hasRows,
        };
    }
    function historyToolbarHTML({ results, boards, selectedBoard, houseRules, bulk }) {
        const filter = ({ id, label, pressed }) => `<button type="button" class="profile-history-filter${pressed ? " is-active" : ""}" aria-pressed="${pressed}" data-profile-history-filter="${id}">${label}</button>`;
        const board = boards.length > 1
            ? `<label class="profile-history-select"><span class="t-micro ink-3">BOARD</span><select data-profile-history-filter="board"><option value="all">ALL BOARDS</option>${boards.map((value) => `<option value="${esc(value)}"${selectedBoard === value ? " selected" : ""}>${esc(value.toUpperCase())}</option>`).join("")}</select></label>`
            : "";
        const buttons = bulk
            ? '<div class="profile-history-bulk"><button type="button" class="profile-history-filter" data-profile-history-bulk="expand">EXPAND ALL</button><button type="button" class="profile-history-filter" data-profile-history-bulk="collapse">COLLAPSE ALL</button></div>'
            : "";
        return `<div class="profile-history-toolbar"><div class="profile-history-filters" role="group" aria-label="Filter completed rounds">${results.map(filter).join("")}${board}${houseRules ? filter(houseRules) : ""}</div>${buttons}</div>`;
    }
    function indexOwnerRecords(account) {
        const ownerRecords = new Map();
        for (const entry of isList(account.matchHistory) ? account.matchHistory : []) {
            if (typeof entry?.matchId === "string")
                ownerRecords.set(entry.matchId, entry);
        }
        return ownerRecords;
    }
    function prepareHistoryPanel(history, account) {
        const accountId = account.id;
        const ownerRecords = indexOwnerRecords(account);
        if (historyFilters.board !== "all" && !history.some((entry) => boardOf(entry) === historyFilters.board))
            historyFilters.board = "all";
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
    function historyPanelHTML(history, account) {
        const { count, summary, display, rows, showRows, toolbar, note } = prepareHistoryPanel(history, account);
        const list = showRows
            ? `<div class="profile-history-list">${rows}</div>`
            : '<div class="profile-history-empty" role="status"><p class="t-body ink-2">NO ROUNDS MATCH THESE FILTERS.</p><button type="button" class="btn-dark" data-profile-history-filter="clear"><span class="t-label f11">CLEAR FILTERS</span></button></div>';
        return `<section class="panel noise pad-16"><div class="section-title"><span data-sprite="diamond" data-size="3"></span><h2 class="t-section g300">Completed rounds</h2><span class="t-micro ink-3" role="status" aria-live="polite">${count}</span></div>${summaryStripHTML(summary, display)}${historyToolbarHTML(toolbar)}${list}<p class="t-micro ink-3 profile-history-note">${note}</p></section>`;
    }
    /** Filters live outside the markup so they survive every re-render, like the open rows. */
    function setProfileHistoryFilter(spec) {
        const text = String(spec);
        const split = text.indexOf(":");
        const key = split === -1 ? text : text.slice(0, split);
        const value = split === -1 ? "" : text.slice(split + 1);
        if (key === "result" && RESULT_FILTERS.some(([name]) => name === value))
            historyFilters.result = value;
        else if (key === "board")
            historyFilters.board = value || "all";
        else if (key === "houseRules")
            historyFilters.houseRules = !historyFilters.houseRules;
        else if (key === "clear")
            Object.assign(historyFilters, { result: "all", board: "all", houseRules: false });
        else
            return false;
        renderProfileHistory();
        return true;
    }
    function setAllProfileHistoryRowsExpanded(expanded) {
        $("#profile-history-content")?.querySelectorAll("[data-profile-history-toggle]").forEach((toggle) => {
            if ((toggle.getAttribute("aria-expanded") === "true") !== expanded)
                setProfileHistoryExpanded(toggle, expanded);
        });
    }
    const FOCUS_ATTRIBUTES = ["data-profile-history-filter", "data-profile-history-bulk", "data-profile-history-toggle"];
    function historyFocusTarget(root) {
        const active = host.getDocument()?.activeElement;
        if (!active || !root.contains(active))
            return null;
        for (const attribute of FOCUS_ATTRIBUTES) {
            const value = active.getAttribute?.(attribute);
            if (value !== null && value !== undefined)
                return { attribute, value };
        }
        return null;
    }
    function restoreHistoryFocus(root, target) {
        if (!target)
            return;
        [...root.querySelectorAll(`[${target.attribute}]`)].find((candidate) => candidate.getAttribute(target.attribute) === target.value)?.focus({ preventScroll: true });
    }
    function subjectMatchRow(match) {
        const result = match.placement === 1 ? "WIN" : match.placement ? `PLACE ${match.placement}` : "MATCH";
        return {
            date: String(match.completedAt || "UNDATED").slice(0, 10), result,
            tone: match.placement === 1 ? "green" : "g100",
            description: `${match.players} PLAYERS · ${match.events} EVENTS`,
        };
    }
    function subjectMatchRowHTML(match) {
        const row = subjectMatchRow(match);
        return `<div class="player-profile-match"><span class="t-micro ink-3">${esc(row.date)}</span><strong class="t-label f11 ${row.tone}">${esc(row.result)}</strong><span class="t-micro ink-3">${esc(row.description)}</span></div>`;
    }
    let historyRenderRevision = 0;
    function renderAccountHistoryShell(root, history, account) {
        const { count, summary, display, rows, showRows, toolbar, note } = prepareHistoryPanel(history, account);
        const showTrend = display.points >= 2;
        renderClientSlot("profileHistory", root, {
            revision: ++historyRenderRevision, kind: "account", count, note, showRows, toolbar,
            summary: { cells: display.cells, showTrend },
        });
        // These two leaves still belong to the existing renderer and chart lifecycle.
        // Owner-only records do not enter the React model or a public/profile lookup.
        const list = root.querySelector(".profile-history-list");
        if (list)
            list.innerHTML = rows;
        if (showTrend)
            root.querySelector(".profile-history-trend")?.insertAdjacentHTML("beforeend", historyTrendSVG(summary, display.points));
    }
    function renderComputerHistory(root, matches, react) {
        if (react) {
            root.querySelectorAll(".profile-history-chart").forEach(disposeChart);
            renderClientSlot("profileHistory", root, { revision: ++historyRenderRevision, kind: "computer", matches: matches.map(subjectMatchRow) });
        }
        else
            root.innerHTML = matches.length ? matches.map(subjectMatchRowHTML).join("") : `<p class="t-body ink-3 social-empty">NO MATCHES YET.</p>`;
    }
    function renderProfileHistory() {
        const root = $("#profile-history-content");
        if (!root)
            return;
        const react = hasClientRenderer("profileHistory");
        if (state.profileSubject) {
            renderComputerHistory(root, state.profileSubject.matches, react);
            return;
        }
        const account = state.account?.account || null;
        const history = accountHistoryList(account);
        if (!account || !history.length) {
            openHistoryRows.clear();
            root.querySelectorAll(".profile-history-chart").forEach(disposeChart);
            if (react)
                renderClientSlot("profileHistory", root, { revision: ++historyRenderRevision, kind: "empty", message: emptyHistoryMessage(account) });
            else
                root.innerHTML = emptyHistoryPanelHTML(account);
            hydrateSprites(root);
            return;
        }
        const focus = historyFocusTarget(root);
        root.querySelectorAll(".profile-history-chart").forEach(disposeChart);
        if (react)
            renderAccountHistoryShell(root, history, account);
        else
            root.innerHTML = historyPanelHTML(history, account);
        restoreOpenHistoryRows(root);
        hydrateSprites(root);
        restoreHistoryFocus(root, focus);
    }
    function historyNetWorthChartSpec(record, accountId) {
        const rows = isList(record?.netWorthTimeline) ? record.netWorthTimeline : [];
        const participants = isList(record?.participants) ? record.participants : [];
        if (rows.length < 2 || !participants.length)
            return null;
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
    function historyWorthPanel(recordValue, accountId) {
        const rows = recordValue?.netWorthTimeline;
        if (!recordValue || !isList(rows))
            return '<p class="profile-history-worth-empty">NOT RECORDED</p>';
        const spec = historyNetWorthChartSpec(recordValue, accountId);
        if (!spec)
            return '<p class="profile-history-worth-empty">NOT ENOUGH ROUNDS TO CHART</p>';
        const last = rows[rows.length - 1];
        const final = spec.series.map((series) => {
            const seat = (recordValue.participants ?? []).findIndex((participant, index) => index < 6 && (participant?.accountId || `seat-${index}`) === series.id);
            const worth = isList(last?.worth) ? last.worth[seat] : null;
            return `${esc(series.name)} ${worth == null ? "-" : esc(formatHistoryMoney(worth))}`;
        }).join(" · ");
        return `<div class="profile-history-chart" data-profile-history-chart="${esc(recordValue.matchId)}"></div><p class="t-micro ink-3 profile-history-chart-note">FINAL NET WORTH · ${final}</p><p class="t-micro ink-3 profile-history-chart-note">NET WORTH = CASH + DEEDS + BUILDINGS − DEBTS · ONE POINT PER ROUND</p>`;
    }
    function historyDetailPanels(recordValue, accountId, participant) {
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
    function historyDetailTabButtons(panels, detailId) {
        const buttons = panels.map(([key, label], index) => `<button type="button" role="tab" id="${detailId}-tab-${key}" aria-selected="${index === 0}" aria-controls="${detailId}-panel-${key}" tabindex="${index === 0 ? "0" : "-1"}" data-profile-history-detail-tab="${key}">${label}</button>`).join("");
        return buttons;
    }
    function historyDetailTabContents(panels, detailId) {
        const contents = panels.map(([key, , content], index) => `<section role="tabpanel" id="${detailId}-panel-${key}" aria-labelledby="${detailId}-tab-${key}" tabindex="0"${index ? " hidden" : ""}>${content}</section>`).join("");
        return contents;
    }
    function ownerDetailsPanels(recordValue, accountId, detailId) {
        const participant = ownParticipantResult(recordValue, accountId);
        const panels = historyDetailPanels(recordValue, accountId, participant);
        const buttons = historyDetailTabButtons(panels, detailId);
        const contents = historyDetailTabContents(panels, detailId);
        const source = recordValue ? "owner" : "unavailable";
        return `<div class="profile-history-details" id="${detailId}" data-profile-detail-source="${source}" hidden><div class="profile-history-detail-tabs" role="tablist" aria-label="Match details">${buttons}</div><div class="profile-detail-scroll" tabindex="0" aria-label="Scrollable match details">${contents}</div></div>`;
    }
    /** One labelled column of the collapsed row; a missing value reads as a dash but stays announced. */
    function historyStat(label, value) {
        const shown = value == null ? '-<span class="sr-only">NOT RECORDED</span>' : esc(value);
        return `<span class="profile-history-stat"><span class="t-micro ink-3">${label}</span><strong class="t-label f12 g100">${shown}</strong></span>`;
    }
    /** Ending cash only comes from the owner's private record, never from the public summary row. */
    function ownerCashValue(ownerRecord, accountId) {
        const cash = ownParticipant(ownerRecord || {}, accountId)?.endingCash;
        const number = cash == null ? null : Number(cash);
        return number !== null && Number.isFinite(number) ? number : null;
    }
    function ownerEndingCash(ownerRecord, accountId) {
        const value = ownerCashValue(ownerRecord, accountId);
        return value === null ? null : formatHistoryMoney(value);
    }
    const STANDARD_BOARD = "standard-40";
    function boardOf(entry) {
        return typeof entry?.boardVariant === "string" ? entry.boardVariant : "";
    }
    function hasHouseRules(entry) {
        return Array.isArray(entry?.rulesetOverrides) && entry.rulesetOverrides.length > 0;
    }
    /** Small tags under the date: only what differs from a plain standard round, plus the best-cash round. */
    function historyChips(entry, best) {
        const chips = [];
        if (best)
            chips.push('<span class="profile-history-chip is-best">BEST CASH</span>');
        if (hasHouseRules(entry))
            chips.push('<span class="profile-history-chip">HOUSE RULES</span>');
        const board = boardOf(entry);
        if (board && board !== STANDARD_BOARD)
            chips.push(`<span class="profile-history-chip">${esc(board.toUpperCase())}</span>`);
        return chips.join("");
    }
    function toggleHistoryRow(toggle) {
        const scrollContainer = toggle.closest("#view-profile")?.querySelector(".profile-main");
        const scrollTop = scrollContainer?.scrollTop ?? 0;
        const expanded = toggle.getAttribute("aria-expanded") !== "true";
        if (!setProfileHistoryExpanded(toggle, expanded))
            return;
        toggle.focus({ preventScroll: true });
        if (scrollContainer)
            scrollContainer.scrollTop = scrollTop;
    }
    function onProfileHistoryClick(event) {
        if (!(event.target instanceof Element))
            return;
        const filter = event.target.closest("[data-profile-history-filter]");
        if (filter && filter.tagName !== "SELECT") {
            setProfileHistoryFilter(filter.getAttribute("data-profile-history-filter"));
            return;
        }
        const bulk = event.target.closest("[data-profile-history-bulk]");
        if (bulk) {
            setAllProfileHistoryRowsExpanded(bulk.getAttribute("data-profile-history-bulk") === "expand");
            return;
        }
        const toggle = event.target.closest("[data-profile-history-toggle]");
        if (toggle) {
            toggleHistoryRow(toggle);
            return;
        }
        const tab = event.target.closest("[data-profile-history-detail-tab]");
        if (!tab || !tab.closest(".profile-history-details"))
            return;
        selectProfileHistoryDetailTab(tab);
        tab.focus({ preventScroll: true });
    }
    function onProfileHistoryKeydown(event) {
        if (!(event.target instanceof Element) || !(event.currentTarget instanceof HTMLElement))
            return;
        const detailTablist = event.target.closest(".profile-history-detail-tabs");
        if (detailTablist) {
            focusProfileTabWithKey(event, detailTablist, "[data-profile-history-detail-tab]");
            return;
        }
        const row = event.target.closest(".profile-history-toggle");
        if (!row)
            return;
        // Up/Down walk the round list; Home/End jump to its ends. Past either end the key keeps its normal scroll.
        const toggles = [...event.currentTarget.querySelectorAll(".profile-history-toggle")];
        const at = toggles.indexOf(row);
        const neighbors = { ArrowDown: toggles[at + 1], ArrowUp: toggles[at - 1], Home: toggles[0], End: toggles[toggles.length - 1] };
        const target = neighbors[event.key];
        if (!target)
            return;
        event.preventDefault();
        target.focus();
    }
    function onProfileHistoryChange(event) {
        if (!(event.target instanceof Element))
            return;
        const select = event.target.closest("select[data-profile-history-filter]");
        if (select)
            setProfileHistoryFilter(`${select.getAttribute("data-profile-history-filter")}:${select.value}`);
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
