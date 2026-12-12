// Night Shift server sync: applies authoritative patrol snapshots, ready
// Generated from client-ts/clientNightShiftServer.ts. Do not edit directly.
// acknowledgements, target gates and offers, and the visibility handshake.
// The server decides scoring; local timing stays in clientNightShift.js.
import { nightRun, nightShiftServerGates, nightShiftServerOffers, nightShiftState } from "./clientNightShiftState.js";
import { awaitSettlementReconnect, finishSettlement } from "./clientNightShiftSettlement.js";
import { confirmServerHit, endNightShift, renderNightShiftHud, spawnNightShiftTarget } from "./clientNightShift.js";
import { measureHit } from "./clientNightShiftEffects.js";
import { REDUCED_MOTION } from "./clientDom.js";
export function readPatrolReply(value) {
    return value !== null && typeof value === "object" ? value : null;
}
export function hitServerTarget(target, event) {
    if (target.dataset.pending)
        return;
    // Capture the moving target at input time; feedback still waits for the server.
    const hit = measureHit(target, event);
    target.dataset.pending = "1";
    const generation = nightRun.nightShiftGeneration;
    const sentAt = Date.now();
    nightRun.host.emitServer("hit-patrol-target", { runToken: nightShiftState.serverRunToken, targetId: target.dataset.targetId }, (value) => {
        if (generation !== nightRun.nightShiftGeneration)
            return;
        const response = readPatrolReply(value);
        if (!response?.success) {
            delete target.dataset.pending;
            return;
        }
        releaseServerOffer(target.dataset.targetId);
        observePatrolClock(response, sentAt);
        if (hit && target.isConnected)
            confirmServerHit(target, hit);
        applyPatrolState(response);
    });
}
export function observePatrolClock(response, sentAt) {
    const serverTime = response?.serverTime;
    if (typeof serverTime !== "number" || !Number.isFinite(serverTime))
        return;
    const receivedAt = Date.now();
    const rtt = Math.max(0, receivedAt - sentAt);
    if (rtt > nightRun.nightShiftClockRtt)
        return;
    nightRun.nightShiftClockRtt = rtt;
    nightRun.nightShiftClockOffset = serverTime - (sentAt + receivedAt) / 2;
}
function estimatedPatrolTime(response) {
    if (response.paused || nightRun.nightShiftClockOffset === null)
        return response.serverTime;
    return Math.max(response.serverTime, Date.now() + nightRun.nightShiftClockOffset);
}
export function syncServerTargetAnimation(element, target, serverNow) {
    if (REDUCED_MOTION || target.deliveryPending)
        return;
    const animation = element.getAnimations?.().find((entry) => entry.animationName?.startsWith("night-target-"));
    if (animation)
        animation.currentTime = Math.max(0, serverNow - Number(target.spawnedAt));
}
export function freezeServerOffers() {
    nightShiftServerOffers.forEach((offer) => {
        if (offer.timer !== null) {
            offer.remaining = Math.max(0, offer.remaining - (Date.now() - offer.startedAt));
            clearTimeout(offer.timer ?? undefined);
            offer.timer = null;
        }
        if (offer.watchdog !== null) {
            offer.watchdogBudget = Math.max(0, offer.watchdogBudget - (Date.now() - offer.watchdogStartedAt));
            clearTimeout(offer.watchdog ?? undefined);
            offer.watchdog = null;
        }
    });
}
function serverOfferFor(target, id) {
    const existing = nightShiftServerOffers.get(id);
    if (existing)
        return existing;
    const offer = { timer: null, watchdog: null, remaining: Math.round(target.duration * 0.16), startedAt: 0,
        watchdogBudget: Math.floor(target.duration * 0.8), watchdogStartedAt: 0, readySent: false, attempts: 0 };
    nightShiftServerOffers.set(id, offer);
    return offer;
}
function offerIsArmed(offer) {
    return offer.timer !== null || offer.watchdog !== null;
}
function armServerOffer(element, target, paused) {
    const id = String(target.id);
    const offer = serverOfferFor(target, id);
    const targetOffer = { element, id, offer };
    if (paused || document.hidden || offerIsArmed(offer))
        return;
    if (offer.readySent) {
        sendServerTargetReady(targetOffer);
        return;
    }
    element.dataset.actionable = "0";
    element.style.pointerEvents = "none";
    offer.startedAt = Date.now();
    offer.timer = setTimeout(() => {
        offer.timer = null;
        const late = Math.max(0, Date.now() - offer.startedAt - offer.remaining);
        offer.watchdogBudget = Math.max(0, offer.watchdogBudget - late);
        offer.remaining = 0;
        if (document.hidden || !nightShiftState.active)
            return;
        sendServerTargetReady(targetOffer);
    }, offer.remaining);
}
function readyWindowStillOpen({ element, id, offer, generation, visibilityGeneration }) {
    return generation === nightRun.nightShiftGeneration
        && visibilityGeneration === nightRun.nightShiftVisibilityGeneration
        && !document.hidden
        && nightShiftState.active
        && element.isConnected
        && nightShiftServerOffers.get(id) === offer;
}
function onReadyWatchdog(targetOffer) {
    const { id, offer } = targetOffer;
    offer.watchdogBudget = Math.max(0, offer.watchdogBudget - (Date.now() - offer.watchdogStartedAt));
    offer.watchdog = null;
    if (nightShiftServerOffers.get(id) !== offer || !nightShiftState.active || document.hidden)
        return;
    if (offer.attempts < 2 && offer.watchdogBudget > 0) {
        sendServerTargetReady(targetOffer);
        return;
    }
    endNightShift("NETWORK INTERRUPTION · SAVING SCORE");
}
function armReadyWatchdog(targetOffer) {
    const { element, offer } = targetOffer;
    // Socket.IO preserves event order, so the ready message precedes any hit.
    // Spend at most 80% of the flight after readiness, excluding hidden time.
    offer.watchdogStartedAt = Date.now();
    const watchdogDelay = Math.max(1, offer.attempts < 2
        ? Math.min(Math.floor(Number(element.dataset.duration) * 0.4), offer.watchdogBudget)
        : offer.watchdogBudget);
    offer.watchdog = setTimeout(() => onReadyWatchdog(targetOffer), watchdogDelay);
}
function handleServerTargetReadyAck(ready, response) {
    const { element, id, offer, generation, sentAt } = ready;
    if (generation !== nightRun.nightShiftGeneration || !nightShiftState.active || nightShiftServerOffers.get(id) !== offer)
        return;
    if (!response?.success) {
        if (document.hidden || element.dataset.hit || element.dataset.pending)
            return;
        endNightShift("NETWORK INTERRUPTION · SAVING SCORE");
        return;
    }
    observePatrolClock(response, sentAt);
    applyPatrolState(response);
}
function markReadyWindowOpen(ready) {
    if (!readyWindowStillOpen(ready))
        return;
    const { element } = ready;
    element.dataset.actionable = "1";
    element.style.pointerEvents = "auto";
}
function sendServerTargetReady(targetOffer) {
    const { element, id, offer } = targetOffer;
    if (!nightShiftState.active || document.hidden || !element.isConnected)
        return;
    offer.readySent = true;
    offer.attempts += 1;
    const generation = nightRun.nightShiftGeneration;
    const visibilityGeneration = nightRun.nightShiftVisibilityGeneration;
    const sentAt = Date.now();
    const ready = { ...targetOffer, generation, visibilityGeneration, sentAt };
    armReadyWatchdog(targetOffer);
    nightRun.host.emitServer("ready-patrol-target", { runToken: nightShiftState.serverRunToken, targetId: id }, (value) => {
        handleServerTargetReadyAck(ready, readPatrolReply(value));
    });
    markReadyWindowOpen(ready);
}
// True when the gate has nothing to schedule: paused or hidden, untimed, or already expired.
function gateHasNoWindow(target, paused, serverTime) {
    if (paused || document.hidden)
        return true;
    if (target.expiresAt === null || !Number.isFinite(target.actionableAt) || !Number.isFinite(target.expiresAt))
        return true;
    return target.expiresAt - serverTime <= 0;
}
function setServerTargetGate(element, target, serverTime, paused) {
    const id = String(target.id);
    const old = nightShiftServerGates.get(id);
    if (old) {
        clearTimeout(old.open ?? undefined);
        clearTimeout(old.close ?? undefined);
    }
    const timers = { open: null, close: null };
    nightShiftServerGates.set(id, timers);
    element.dataset.actionable = "0";
    element.style.pointerEvents = "none";
    if (gateHasNoWindow(target, paused, serverTime))
        return;
    scheduleServerGate(element, id, target, serverTime, timers);
}
function scheduleServerGate(element, id, target, serverTime, timers) {
    const untilOpen = Number(target.actionableAt) - serverTime;
    const untilClose = Number(target.expiresAt) - serverTime;
    const open = () => {
        if (!element.isConnected || element.dataset.hit || document.hidden)
            return;
        element.dataset.actionable = "1";
        element.style.pointerEvents = "auto";
    };
    if (untilOpen <= 0)
        open();
    else
        timers.open = setTimeout(open, untilOpen);
    timers.close = setTimeout(() => {
        element.dataset.actionable = "0";
        element.style.pointerEvents = "none";
        if (!element.dataset.hit)
            element.remove();
        nightShiftServerGates.delete(id);
    }, untilClose);
}
function releaseServerOffer(id) {
    if (id === undefined)
        return;
    const offer = nightShiftServerOffers.get(id);
    if (!offer)
        return;
    clearTimeout(offer.timer ?? undefined);
    clearTimeout(offer.watchdog ?? undefined);
    nightShiftServerOffers.delete(id);
}
function releaseServerGate(id) {
    if (id === undefined)
        return;
    const timers = nightShiftServerGates.get(id);
    if (!timers)
        return;
    clearTimeout(timers.open ?? undefined);
    clearTimeout(timers.close ?? undefined);
    nightShiftServerGates.delete(id);
}
function liveServerTargets(response, serverNow) {
    if (!Array.isArray(response.targets))
        return [];
    const targets = response.targets;
    return targets.filter(target => target.deliveryPending || (target.expiresAt !== null && Number.isFinite(target.expiresAt) && target.expiresAt > serverNow));
}
function pruneUnlistedServerTargets(layer, ids) {
    layer?.querySelectorAll(".night-target:not([data-hit])").forEach((element) => {
        const id = element.dataset.targetId;
        if (id !== undefined && ids.has(id))
            return;
        releaseServerGate(id);
        releaseServerOffer(id);
        element.remove();
    });
}
function findTargetElement(layer, targetId) {
    return [...layer.querySelectorAll(".night-target")].find((el) => el.dataset.targetId === String(targetId));
}
function syncServerTarget(element, target, serverNow, paused) {
    if (target.deliveryPending) {
        armServerOffer(element, target, paused);
        return;
    }
    releaseServerOffer(String(target.id));
    syncServerTargetAnimation(element, target, serverNow);
    setServerTargetGate(element, target, serverNow, paused);
}
function applyServerRunCounters(response, serverNow) {
    nightShiftState.wave = response.wave;
    nightShiftState.score = response.score;
    nightShiftState.hearts = response.hearts;
    nightShiftState.misses = response.misses;
    nightShiftState.endsAt = Date.now() + Math.max(0, response.endsAt - serverNow);
}
function syncOneServerTarget(layer, target, serverNow, paused) {
    if (!layer?.querySelectorAll)
        return;
    let element = findTargetElement(layer, target.id);
    if (!element) {
        // The existing presentation skips position sync for pending offers, whose
        // server timestamp is null until delivery is acknowledged.
        spawnNightShiftTarget(target, serverNow);
        element = findTargetElement(layer, target.id);
    }
    if (element && !element.dataset.hit)
        syncServerTarget(element, target, serverNow, paused);
}
function syncServerTargetList(response, serverNow) {
    const layer = document.querySelector("#night-targets");
    const targets = liveServerTargets(response, serverNow);
    pruneUnlistedServerTargets(layer, new Set(targets.map((target) => String(target.id))));
    for (const target of targets)
        syncOneServerTarget(layer, target, serverNow, response.paused);
}
function isCurrentPatrolRun(reply) {
    return nightShiftState.active && nightRun.nightShiftServerRun && reply?.runToken === nightShiftState.serverRunToken;
}
function hasNewPatrolRevision(revision) {
    return typeof revision === "number" && Number.isFinite(revision)
        && !(revision <= nightRun.nightShiftServerRevision);
}
function patrolSnapshotForApply(value) {
    const reply = readPatrolReply(value);
    if (!isCurrentPatrolRun(reply))
        return null;
    const revision = reply?.revision;
    if (!hasNewPatrolRevision(revision))
        return null;
    return { response: reply, revision };
}
function patrolEndMessage(response) {
    return response.endReason === "delivery-timeout" ? "NETWORK INTERRUPTION · SAVING SCORE" : "SHIFT LOST · NO HEARTS LEFT";
}
export function applyPatrolState(value) {
    const snapshot = patrolSnapshotForApply(value);
    if (!snapshot)
        return;
    // The trusted room adapter supplies the rest of the snapshot projection.
    const { response, revision } = snapshot;
    nightRun.nightShiftServerRevision = revision;
    const serverNow = estimatedPatrolTime(response);
    applyServerRunCounters(response, serverNow);
    syncServerTargetList(response, serverNow);
    renderNightShiftHud(response.paused ? "NIGHT SHIFT PAUSED" : "TAG THE FLY-BYS BEFORE THEY REACH THE BORDER");
    if (response.ended)
        endNightShift(patrolEndMessage(response));
}
// The server's pause flag and the tab's visibility must agree once the run starts.
function reconcilePausedRunWithVisibility(response) {
    if (document.hidden && !response.paused)
        sendPatrolVisibility("pause-patrol-run");
    else if (!document.hidden && response.paused)
        sendPatrolVisibility("resume-patrol-run");
}
export function nightShiftRunStartAck(response) {
    if (!response?.success || !response.runToken) {
        nightShiftState.serverRunError = String(response?.error || "Score sync unavailable.").slice(0, 120);
        endNightShift("SCORE SYNC UNAVAILABLE");
        return;
    }
    nightShiftState.serverRunError = null;
    nightShiftState.serverRunToken = response.runToken;
    applyPatrolState(response);
    if (!nightShiftState.active)
        return;
    if (document.hidden || response.paused) {
        document.body.classList.add("night-shift-paused");
        reconcilePausedRunWithVisibility(response);
    }
    else {
        document.body.classList.remove("night-shift-paused");
    }
}
export function handlePatrolDisconnect() {
    if (nightRun.nightShiftSettlement) {
        if (nightRun.nightShiftSettlement.token)
            awaitSettlementReconnect(nightRun.nightShiftSettlement);
        else
            finishSettlement(nightRun.nightShiftSettlement, { success: false, error: "Connection lost. The patrol score could not be confirmed." });
    }
    if (!nightShiftState.active || !nightRun.nightShiftServerRun)
        return;
    nightRun.nightShiftGeneration += 1;
    nightShiftState.serverRunToken = null;
    nightShiftState.serverRunError = "Connection lost. This score was not saved.";
    endNightShift("CONNECTION LOST · SCORE NOT SAVED");
}
function abortPatrolSync(error, endMessage) {
    nightShiftState.serverRunError = error;
    nightShiftState.serverRunToken = null;
    nightRun.host.parlorNotice("NIGHT SHIFT", error, "error");
    endNightShift(endMessage);
}
function syncPausedBodyClass() {
    if (document.hidden)
        document.body.classList.add("night-shift-paused");
    else
        document.body.classList.remove("night-shift-paused");
}
function failPatrolVisibility(response) {
    const error = String(response?.error || "Score sync unavailable.").slice(0, 120);
    abortPatrolSync(error, /expired/i.test(error) ? "PAUSED RUN EXPIRED · SCORE NOT SAVED" : "SCORE SYNC UNAVAILABLE · SCORE NOT SAVED");
}
function reconcilePatrolVisibility(visibilityGeneration, retry) {
    if (retry === 0) {
        sendPatrolVisibility(document.hidden ? "pause-patrol-run" : "resume-patrol-run", visibilityGeneration, 1);
        return;
    }
    abortPatrolSync("Could not synchronize patrol visibility.", "SCORE SYNC UNAVAILABLE · SCORE NOT SAVED");
}
export function sendPatrolVisibility(event, visibilityGeneration = nightRun.nightShiftVisibilityGeneration, retry = 0) {
    if (!nightShiftState.serverRunToken)
        return;
    const generation = nightRun.nightShiftGeneration;
    const sentAt = Date.now();
    nightRun.host.emitServer(event, { runToken: nightShiftState.serverRunToken }, (value) => {
        if (generation !== nightRun.nightShiftGeneration || !nightShiftState.active || visibilityGeneration !== nightRun.nightShiftVisibilityGeneration)
            return;
        const response = readPatrolReply(value);
        if (!response?.success) {
            failPatrolVisibility(response);
            return;
        }
        observePatrolClock(response, sentAt);
        applyPatrolState(response);
        if (!nightShiftState.active)
            return;
        if (Boolean(response.paused) !== document.hidden) {
            reconcilePatrolVisibility(visibilityGeneration, retry);
            return;
        }
        syncPausedBodyClass();
    });
}
