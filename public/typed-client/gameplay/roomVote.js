// Generated from client-v2/src/gameplay; do not edit.
const CLOSED_LINGER_MS = 8000;
const FEEDBACK_LINGER_MS = 6000;
// Server rejection codes become plain sentences. Sentences the server already
// wrote (anything with a space) are shown untouched.
const REJECTION_COPY = Object.freeze({
    "already-voted": "You already voted on this one.",
    "ineligible-voter": "You can't vote on this one.",
    "vote-closed": "This vote has already closed.",
    "vote-expired": "This vote ran out of time.",
    "stale-vote": "That vote didn't go through. Try again.",
    "invalid-time": "That vote didn't go through. Try again.",
    "invalid-choice": "That vote didn't go through. Try again.",
    "replayed-request": "That vote didn't go through. Try again.",
});
function escapeText(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
    }[character] ?? character));
}
function requestId(createRequestId) {
    return typeof createRequestId === "function"
        ? createRequestId("room-votekick")
        : `room-votekick-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36)}`;
}
function voteRejectionCopy(error) {
    const text = String(error ?? "").trim();
    if (!text)
        return "The room vote could not be updated.";
    if (Object.prototype.hasOwnProperty.call(REJECTION_COPY, text))
        return REJECTION_COPY[text] ?? text;
    return text;
}
function voteDisplay(vote, currentTime) {
    const status = String(vote.status || "active");
    const seconds = Math.max(0, Math.ceil((Number(vote.expiresAt) - currentTime) / 1000));
    const isOpen = status === "open" || status === "active";
    const isActive = isOpen && seconds > 0;
    const displayStatus = isOpen && seconds === 0 ? "expired" : status;
    return { status, seconds, isActive, displayStatus };
}
function voteResultCopy(status, displayStatus, summary = "") {
    if (status === "closed")
        return String(summary || "").trim() || "Vote closed.";
    if (status === "passed")
        return "Vote passed. The room is settling this seat.";
    if (status === "failed" || displayStatus === "expired")
        return "Vote closed without removing the player.";
    return "If passed, removes this player and settles their assets and debts.";
}
function voteAnnouncement(announcement) {
    return `<span class="sr-only" data-votekick-status role="status" aria-live="${announcement ? "polite" : "off"}">${escapeText(announcement)}</span>`;
}
function voteProgress(vote) {
    const yesCount = Number(vote.yesCount) || 0;
    const needed = Number(vote.requiredYes) || 1;
    return Math.min(100, Math.max(0, yesCount / needed * 100));
}
function voteCount(value) {
    return Number(value) || 0;
}
function ballotModel(vote, details, view, target, result) {
    return {
        kind: "ballot", voteId: vote.voteId, target, status: details.isActive ? "OPEN" : details.displayStatus.toUpperCase(),
        active: details.isActive, seconds: details.seconds, yes: voteCount(vote.yesCount), no: voteCount(vote.noCount),
        needed: voteCount(vote.requiredYes), eligible: voteCount(vote.eligibleCount), progress: voteProgress(vote),
        result, note: view.note, isTarget: view.isTarget, disabled: view.buttonsDisabled, announcement: "",
    };
}
function voteExpiryMarkup(ballot) {
    if (!ballot.active)
        return `<button type="button" class="btn-dark" data-votekick-action="dismiss"><span class="t-label f11">DISMISS</span></button>`;
    return `<span class="room-vote-expiry" data-votekick-expiry aria-label="${ballot.seconds} seconds remaining">${ballot.seconds}s</span>`;
}
function voteActionsMarkup(ballot) {
    if (!ballot.active || ballot.isTarget)
        return "";
    const disabled = ballot.disabled ? "disabled" : "";
    return `<div class="room-vote-actions"><button type="button" class="cta-red" data-votekick-choice="yes" ${disabled}><span class="cta-text cta-text-sm">VOTE YES</span></button><button type="button" class="btn-dark" data-votekick-choice="no" ${disabled}><span class="t-label f11">VOTE NO</span></button></div>`;
}
function votePanelMarkup(ballot) {
    return `<section class="room-vote-panel panel noise" aria-labelledby="room-vote-title"><div class="room-vote-head"><div><span class="t-micro g400">ROOM VOTE · <span data-votekick-label>${escapeText(ballot.status)}</span></span><h2 class="t-section g100" id="room-vote-title">${escapeText(ballot.target)}</h2></div>${voteExpiryMarkup(ballot)}</div><div class="room-vote-counts"><div><span class="t-micro ink-3">YES</span><strong data-votekick-yes>${ballot.yes}</strong></div><div><span class="t-micro ink-3">NO</span><strong data-votekick-no>${ballot.no}</strong></div><div><span class="t-micro ink-3">NEEDED</span><strong data-votekick-needed>${ballot.needed}</strong></div></div><div class="room-vote-progress" data-votekick-progress role="progressbar" aria-label="Yes votes" aria-valuemin="0" aria-valuemax="${ballot.eligible}" aria-valuenow="${ballot.yes}"><span style="width:${ballot.progress}%"></span></div><p class="t-body ink-2 room-vote-consequence" data-votekick-consequence>${escapeText(ballot.result)}</p><p class="t-body ink-2" data-votekick-note tabindex="-1">${escapeText(ballot.note)}</p>${voteActionsMarkup(ballot)}${voteAnnouncement(ballot.announcement)}</section>`;
}
const BALLOT_NOTE = "[data-votekick-note]";
const BALLOT_CHOICE = "[data-votekick-choice]";
const BALLOT_STATUS = "[data-votekick-status]";
const PATCHED_BALLOT_TEXT = {
    yes: "[data-votekick-yes]",
    no: "[data-votekick-no]",
    needed: "[data-votekick-needed]",
    result: "[data-votekick-consequence]",
    note: BALLOT_NOTE,
};
function replaceText(node, value) {
    const text = String(value);
    if (node && node.textContent !== text)
        node.textContent = text;
}
function patchVoteCountdown(panel, seconds) {
    const expiry = panel.querySelector("[data-votekick-expiry]");
    replaceText(expiry, `${seconds}s`);
    expiry?.setAttribute?.("aria-label", `${seconds} seconds remaining`);
}
function patchVoteProgress(panel, ballot) {
    const progress = panel.querySelector("[data-votekick-progress]");
    progress?.setAttribute?.("aria-valuenow", String(ballot.yes));
    const bar = progress?.querySelector?.("span");
    if (bar?.style)
        bar.style.width = `${ballot.progress}%`;
}
function announceStatus(panel, result) {
    const announcer = panel.querySelector(BALLOT_STATUS);
    if (!announcer)
        return;
    announcer.textContent = result;
    announcer.setAttribute?.("aria-live", "polite");
}
function patchVoteChoice(panel, button, disabled) {
    if (button.disabled === disabled)
        return;
    const hadFocus = typeof document !== "undefined" && document.activeElement === button;
    button.disabled = disabled;
    if (hadFocus)
        panel.querySelector(BALLOT_NOTE)?.focus?.();
}
function patchCurrentVote(panel, ballot) {
    patchVoteCountdown(panel, ballot.seconds);
    const keys = Object.keys(PATCHED_BALLOT_TEXT);
    for (const key of keys)
        replaceText(panel.querySelector(PATCHED_BALLOT_TEXT[key]), ballot[key]);
    patchVoteProgress(panel, ballot);
    if (ballot.announcement)
        announceStatus(panel, ballot.announcement);
    const buttons = panel.querySelectorAll?.(BALLOT_CHOICE) || [];
    buttons.forEach(button => patchVoteChoice(panel, button, ballot.disabled));
}
function openBallotNote({ isTarget, pending, previous, ineligible }) {
    if (isTarget)
        return "This vote is about you, so you can't vote on it.";
    if (pending)
        return "Sending your vote…";
    if (previous === "voted")
        return "You already voted on this one.";
    if (previous)
        return `You voted ${previous.toUpperCase()}.`;
    return ineligible ? "You can't vote on this one." : "";
}
function focusWillBeDisabled(panel, ballot) {
    if (!ballot.disabled)
        return false;
    const active = panel.ownerDocument?.activeElement;
    if (!active?.matches?.(BALLOT_CHOICE))
        return false;
    if ("disabled" in active && active.disabled)
        return false;
    return panel.contains(active);
}
function clearScheduledTimer(cancel, timer) {
    if (timer !== null)
        cancel(timer);
    return null;
}
function nearestButton(event, selector) {
    const target = event.target;
    if (!target || !("closest" in target) || typeof target.closest !== "function")
        return null;
    return target.closest(selector);
}
export function createRoomVoteController(renderer, { container, emit = () => { }, createRequestId, now = Date.now, schedule = setTimeout, cancel = clearTimeout, } = {}) {
    if (!container)
        return { requestStart() { }, update() { }, destroy() { } };
    const panel = container;
    let vote = null;
    let confirmTargetId = "";
    let players = [];
    let serverOffset = 0;
    let timer = null;
    let lingerTimer = null;
    let feedbackTimer = null;
    let pendingChoice = null;
    let lastStatus = "";
    let feedback = "";
    let renderedKey = "";
    let announcement = "";
    let dismissedVoteId = "";
    // Per-vote local memory: the public snapshot never says who voted, so the
    // panel remembers this player's own ballot (and any ineligible rejection).
    const myBallots = new Map();
    const ineligibleVotes = new Set();
    const clearTimer = () => { timer = clearScheduledTimer(cancel, timer); };
    const clearLinger = () => { lingerTimer = clearScheduledTimer(cancel, lingerTimer); };
    const clearFeedbackTimer = () => { feedbackTimer = clearScheduledTimer(cancel, feedbackTimer); };
    const findPlayer = (id) => players.find(player => String(player.serverId || player.id) === String(id));
    const pendingHere = () => pendingChoice !== null && pendingChoice.voteId === vote?.voteId;
    const localPlayerId = () => players[0]?.serverId || players[0]?.id;
    const showFeedback = (text) => {
        feedback = text;
        clearFeedbackTimer();
        feedbackTimer = schedule(() => {
            feedbackTimer = null;
            feedback = "";
            render();
        }, FEEDBACK_LINGER_MS);
    };
    const clearFeedback = () => {
        feedback = "";
        clearFeedbackTimer();
    };
    const renderFeedback = () => {
        const key = `feedback:${feedback}`;
        if (renderedKey === key)
            return;
        renderedKey = key;
        panel.hidden = !feedback;
        if (renderer.render(panel, feedback ? { kind: "feedback", text: feedback } : null))
            return;
        panel.innerHTML = feedback ? `<p class="room-vote-panel panel noise t-body" role="status" aria-live="polite">${escapeText(feedback)}</p>` : "";
    };
    const renderConfirmation = () => {
        renderedKey = "";
        const target = findPlayer(confirmTargetId);
        const targetLabel = target?.name || "this player";
        if (renderer.render(panel, { kind: "confirm", target: targetLabel }))
            return;
        panel.innerHTML = `<section class="room-vote-panel panel noise" aria-labelledby="room-vote-title"><div class="room-vote-head"><div><span class="t-micro g400">ROOM VOTE · CONFIRM</span><h2 class="t-section g100" id="room-vote-title">Remove ${escapeText(targetLabel)}?</h2></div><button type="button" class="btn-dark" data-votekick-action="cancel"><span class="t-label f11">CANCEL</span></button></div><p class="t-body ink-2">If passed, this player leaves this room. Their assets and debts are settled.</p><button type="button" class="cta-red room-vote-confirm" data-votekick-action="start"><span class="cta-text cta-text-sm">START THE VOTE</span></button></section>`;
    };
    const voteView = (vote, details) => {
        const playerId = localPlayerId();
        const isTarget = Boolean(playerId) && String(playerId) === String(vote.targetPlayerId);
        const previous = myBallots.get(vote.voteId);
        const ineligible = ineligibleVotes.has(vote.voteId);
        const pending = pendingHere();
        const buttonsDisabled = !details.isActive || pending || Boolean(previous) || ineligible;
        const note = details.isActive ? openBallotNote({ isTarget, pending, previous, ineligible }) : "";
        return { isTarget, buttonsDisabled, note: feedback || note };
    };
    const scheduleClose = (vote, details) => {
        if (details.isActive || lingerTimer !== null)
            return;
        const closingId = vote.voteId;
        lingerTimer = schedule(() => {
            lingerTimer = null;
            dismissedVoteId = closingId;
            render();
        }, CLOSED_LINGER_MS);
    };
    const renderBallot = (key, ballot, newAnnouncement) => {
        if (renderer.hasRenderer()) {
            // Preserve the one-shot screen-reader announcement between countdown ticks.
            if (key !== renderedKey)
                announcement = newAnnouncement;
            renderedKey = key;
            const focusNote = focusWillBeDisabled(panel, ballot);
            renderer.render(panel, { ...ballot, announcement });
            if (focusNote)
                panel.querySelector(BALLOT_NOTE)?.focus();
            return;
        }
        const announcedBallot = { ...ballot, announcement: newAnnouncement };
        if (typeof panel.querySelector === "function" && key === renderedKey) {
            patchCurrentVote(panel, announcedBallot);
            return;
        }
        renderedKey = key;
        panel.innerHTML = votePanelMarkup(announcedBallot);
    };
    const renderCurrentVote = (vote) => {
        const details = voteDisplay(vote, now() + serverOffset);
        const resultCopy = voteResultCopy(details.status, details.displayStatus, vote.summary);
        const newAnnouncement = lastStatus !== details.displayStatus ? resultCopy : "";
        lastStatus = details.displayStatus;
        const view = voteView(vote, details);
        const target = findPlayer(vote.targetPlayerId)?.name || "PLAYER";
        const key = `${vote.voteId}|${details.isActive}|${details.displayStatus}|${view.isTarget}`;
        renderBallot(key, ballotModel(vote, details, view, target, resultCopy), newAnnouncement);
        if (details.isActive)
            timer = schedule(render, 1000);
        else
            scheduleClose(vote, details);
    };
    const render = () => {
        clearTimer();
        if (!vote?.voteId && !confirmTargetId)
            return renderFeedback();
        if (vote?.voteId && vote.voteId === dismissedVoteId) {
            return renderFeedback();
        }
        panel.hidden = false;
        if (confirmTargetId)
            return renderConfirmation();
        if (vote)
            renderCurrentVote(vote);
    };
    const emitVote = (eventName, payload, onDone) => {
        emit(eventName, payload, response => {
            if (response?.success === false) {
                showFeedback(voteRejectionCopy(response.error));
            }
            if (typeof onDone === "function")
                onDone(response);
            if (response?.success === false)
                render();
        });
    };
    const settleChoice = (voteId, choice, response) => {
        if (pendingChoice?.voteId === voteId)
            pendingChoice = null;
        if (response?.success !== false) {
            myBallots.set(voteId, choice);
            render();
            return;
        }
        if (response.error === "already-voted")
            myBallots.set(voteId, "voted");
        if (response.error === "ineligible-voter")
            ineligibleVotes.add(voteId);
    };
    const onChoiceClick = (event) => {
        const choiceButton = nearestButton(event, BALLOT_CHOICE);
        if (!choiceButton || choiceButton.disabled)
            return false;
        if (pendingHere() || !vote?.voteId)
            return false;
        const voteId = vote.voteId;
        const choice = choiceButton.dataset.votekickChoice;
        if (choice !== "yes" && choice !== "no")
            return false;
        pendingChoice = { voteId, choice };
        clearFeedback();
        render();
        emitVote("room-votekick-cast", { voteId, choice, requestId: requestId(createRequestId) }, response => settleChoice(voteId, choice, response));
        return true;
    };
    const cancelConfirmation = () => {
        vote = null;
        confirmTargetId = "";
        clearFeedback();
        render();
    };
    const dismissVote = () => {
        if (!vote?.voteId)
            return;
        dismissedVoteId = vote.voteId;
        clearLinger();
        render();
    };
    const startConfirmedVote = () => {
        if (!confirmTargetId)
            return;
        const targetPlayerId = confirmTargetId;
        confirmTargetId = "";
        render();
        // Starting a vote casts the starter's own YES on the server.
        emitVote("room-votekick-start", { targetPlayerId, requestId: requestId(createRequestId) }, response => {
            if (response?.success !== false && response?.vote?.voteId)
                myBallots.set(response.vote.voteId, "yes");
        });
    };
    const onActionClick = (event) => {
        const action = nearestButton(event, "[data-votekick-action]")?.dataset.votekickAction;
        if (action === "cancel")
            cancelConfirmation();
        else if (action === "dismiss")
            dismissVote();
        else if (action === "start")
            startConfirmedVote();
    };
    const onClick = (event) => {
        if (!onChoiceClick(event))
            onActionClick(event);
    };
    panel.addEventListener("click", onClick);
    return {
        requestStart(targetPlayerId, currentPlayers = players) {
            players = currentPlayers;
            clearFeedback();
            vote = null;
            confirmTargetId = targetPlayerId;
            render();
        },
        update(nextVote, nextPlayers = players, serverTime) {
            const previousId = vote?.voteId || "";
            vote = nextVote || null;
            confirmTargetId = "";
            players = Array.isArray(nextPlayers) ? nextPlayers : [];
            if (vote?.voteId && vote.voteId !== previousId) {
                // A new vote starts clean: no inherited pending choice or rejection.
                pendingChoice = null;
                clearFeedback();
                clearLinger();
                lastStatus = "";
            }
            if (Number.isFinite(Number(serverTime)) && Number(serverTime) > 0)
                serverOffset = Number(serverTime) - now();
            if (!vote) {
                pendingChoice = null;
                clearLinger();
            }
            render();
        },
        destroy() {
            clearTimer();
            clearLinger();
            clearFeedbackTimer();
            panel.removeEventListener("click", onClick);
            if (!renderer.render(panel, null))
                panel.innerHTML = "";
            panel.hidden = true;
            vote = null;
            confirmTargetId = "";
            players = [];
            pendingChoice = null;
            feedback = "";
            myBallots.clear();
            ineligibleVotes.clear();
        },
    };
}
