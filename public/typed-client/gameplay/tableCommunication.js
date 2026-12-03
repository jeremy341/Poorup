// Generated from client-v2/src/gameplay; do not edit.
// The same room communications run under both shipped desktop renderers.
// Socket events and layout remain with the existing browser adapters.
import { createChatSender } from "./actionFeedback.js";
export function getChatRenderPlan({ isFirstRender = false, isNearBottom = false, roomChanged = false, hasNewMessages = false, } = {}) {
    const resetView = isFirstRender || roomChanged;
    const shouldFollow = isNearBottom && hasNewMessages;
    return {
        updateContent: resetView || shouldFollow,
        followBottom: resetView || shouldFollow,
        showNewMessages: !resetView && !isNearBottom && hasNewMessages,
    };
}
export function hasUnrenderedMessages(messages, renderedCount, renderedTail) {
    // An empty chat has no tail. Match the renderer's null, not undefined.
    return messages.length !== renderedCount || (messages.at(-1) ?? null) !== renderedTail;
}
export function createChatFeedProjection() {
    let nextKey = 0;
    let mounted = [];
    function project(message) {
        const key = nextKey++;
        const text = String(message.text);
        return message.system
            ? { key, kind: "system", text }
            : { key, kind: "player", text, who: String(message.who), color: String(message.color ?? "") };
    }
    return function projectFeed(recent, tailIndex) {
        // Reuse mounted rows by identity (not text, names or array positions)
        // so React appends precisely the same rows as the original renderer.
        const retain = Number.isInteger(tailIndex) && tailIndex >= 0 && tailIndex < recent.length;
        mounted = retain
            ? [...mounted, ...recent.slice(tailIndex + 1).map(project)].slice(-recent.length)
            : recent.map(project);
        return { rows: mounted };
    };
}
const CHAT_STORED_ROWS = 80;
const CHAT_VISIBLE_ROWS = 60;
const ACTIVITY_ROWS = 40;
const CHAT_FOLLOW_MARGIN_PX = 32;
export function createTableCommunication(state, ports) {
    const $ = (selector) => ports.document.querySelector(selector);
    const now = ports.now ?? (() => Date.now());
    const random = ports.random ?? (() => Math.random());
    const idSuffix = () => random().toString(36).slice(2, 8);
    let hasRenderedChat = false;
    let lastRenderedChatRoomCode = "";
    let lastRenderedChatCount = 0;
    let lastRenderedChatTail = null;
    function say(text, who) {
        // Room lifecycle/connection notices never impersonate a chat sender.
        if (!who)
            return;
        state.messages.push({ who: who.name, color: who.textColor, text });
        if (state.messages.length > CHAT_STORED_ROWS)
            state.messages.splice(0, state.messages.length - CHAT_STORED_ROWS);
    }
    function addActivityNotice(text) {
        const value = String(text || "").trim();
        if (!value)
            return;
        if (state.activityRoomCode !== state.roomCode) {
            state.activityRoomCode = state.roomCode;
            state.activityNotices = [];
        }
        state.activityNotices.unshift({ id: `${now()}-${idSuffix()}`, text: value, timestamp: now() });
        state.activityNotices = state.activityNotices.slice(0, ACTIVITY_ROWS);
        ports.syncLog({ feed: state.lastGameFeed });
    }
    function record(text) {
        state.log.unshift(text);
        if (state.log.length > ACTIVITY_ROWS)
            state.log.length = ACTIVITY_ROWS;
    }
    function setConnectionStatus(status, announce = false) {
        const changed = state.connectionStatus !== status;
        if (changed)
            state.connectionStatus = status;
        ports.renderConnectionStatus();
        ports.renderHomeSignals();
        ports.refreshHomeDirectory();
        if (!changed || !announce)
            return;
        const copy = ports.connectionCopy[status] || ports.connectionCopy.offline;
        const message = status === "online" ? "Live table connection restored." : `Table connection ${copy.toLowerCase()}.`;
        if (state.lastConnectionAnnouncement === message)
            return;
        state.lastConnectionAnnouncement = message;
        ports.announceSystemLine(message);
    }
    function createRequestId(kind) {
        return String(state.clientId || "client") + ":" + String(kind || "action") + ":" + now() + ":" + idSuffix();
    }
    function hasUnrenderedChatMessages() {
        return hasUnrenderedMessages(state.messages, lastRenderedChatCount, lastRenderedChatTail);
    }
    function isNearBottom(body) {
        return body.scrollHeight - body.scrollTop - body.clientHeight <= CHAT_FOLLOW_MARGIN_PX;
    }
    function chatRenderPlan(body) {
        return getChatRenderPlan({
            isFirstRender: !hasRenderedChat,
            isNearBottom: isNearBottom(body),
            roomChanged: hasRenderedChat && state.roomCode !== lastRenderedChatRoomCode,
            hasNewMessages: hasUnrenderedChatMessages(),
        });
    }
    function chatMessageHTML(message) {
        const esc = ports.escape;
        if (message.system) {
            return `<p class="t-body chat-line"><span class="ink-3">» </span><span class="g-muted">${esc(message.text)}</span></p>`;
        }
        return `<p class="t-body chat-line"><span style="color:${message.color}">${esc(message.who)}:</span> <span class="ink-2">${esc(message.text)}</span></p>`;
    }
    // The role=log receives only new rows. Appending and trimming older rows
    // preserves both the reader's selection and additions-only announcements.
    function renderChatMessages(body) {
        const recent = state.messages.slice(-CHAT_VISIBLE_ROWS);
        const tailIndex = hasRenderedChat && state.roomCode === lastRenderedChatRoomCode && lastRenderedChatTail
            ? recent.lastIndexOf(lastRenderedChatTail)
            : -1;
        if (!ports.renderChatFeed(body, recent, tailIndex)) {
            if (tailIndex >= 0) {
                const fresh = recent.slice(tailIndex + 1);
                if (fresh.length)
                    body.insertAdjacentHTML("beforeend", fresh.map(chatMessageHTML).join(""));
                while (body.childElementCount > recent.length && body.firstElementChild)
                    body.firstElementChild.remove();
            }
            else {
                body.innerHTML = recent.map(chatMessageHTML).join("");
            }
        }
        hasRenderedChat = true;
        lastRenderedChatRoomCode = state.roomCode;
        lastRenderedChatCount = state.messages.length;
        lastRenderedChatTail = state.messages.at(-1) || null;
    }
    function syncChatScroll(body, affordance, plan) {
        if (plan.followBottom)
            body.scrollTop = body.scrollHeight;
        if (plan.showNewMessages)
            affordance?.classList.remove("is-hidden");
        else
            affordance?.classList.add("is-hidden");
    }
    function syncChatInput() {
        const joined = state.phase !== "home" && state.players.length > 0;
        const input = $("#chat-input");
        const submit = $("#chat-send");
        if (input) {
            input.disabled = !joined;
            input.placeholder = joined ? "Say something…" : "Join the room to chat…";
        }
        if (submit)
            submit.disabled = !joined;
    }
    function renderChat() {
        const body = $("#chat-body");
        if (body) {
            const renderPlan = chatRenderPlan(body);
            if (renderPlan.updateContent)
                renderChatMessages(body);
            syncChatScroll(body, $("#chat-new-message"), renderPlan);
        }
        syncChatInput();
        ports.renderChatDock();
    }
    const onChatFormSubmit = createChatSender({
        getInput: () => $("#chat-input"),
        canSend: () => state.players.some(player => player.clientId === state.clientId),
        send: (text, done) => {
            const status = ports.captureActionStatusNode();
            ports.emit("send-chat", { text }, (reply) => {
                ports.reportChatError(reply, "Message could not be sent.", status);
                done(reply);
            });
        },
    });
    function bindChatScroll() {
        $("#chat-new-message")?.addEventListener("click", () => {
            const body = $("#chat-body");
            if (!body)
                return;
            body.scrollTop = body.scrollHeight;
            renderChat();
        });
        $("#chat-body")?.addEventListener("scroll", () => {
            const body = $("#chat-body");
            if (body && isNearBottom(body)) {
                if (hasUnrenderedChatMessages())
                    renderChat();
                else
                    $("#chat-new-message")?.classList.add("is-hidden");
            }
        });
    }
    return {
        say, addActivityNotice, recordActivity: addActivityNotice, record, createRequestId,
        setConnectionStatus, renderChat, bindChatScroll, onChatFormSubmit,
    };
}
