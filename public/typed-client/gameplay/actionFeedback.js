// Generated from client-v2/src/gameplay; do not edit.
export function createActionFeedback(document, hooks) {
    const statusByControl = new WeakMap();
    function announceActionStatus(message, statusNode = null) {
        const text = hooks.friendlyActionError(message || 'Action could not be completed.');
        if (statusNode) {
            statusNode.textContent = text;
            statusNode.hidden = false;
        }
        const announcer = document.querySelector('#error-announcer');
        if (announcer)
            announcer.textContent = text;
    }
    function captureActionStatusNode(control = document.activeElement) {
        if (!control || typeof control.closest !== 'function')
            return null;
        const host = control.closest('[role="dialog"], .modal, .panel') || control.form || control.parentElement;
        if (!host)
            return null;
        const previous = statusByControl.get(control);
        if (previous?.isConnected) {
            previous.textContent = '';
            previous.hidden = true;
            return previous;
        }
        const statusNode = document.createElement('p');
        statusNode.className = 'action-status t-micro';
        // The global assertive announcer handles the single spoken copy. This
        // local note stays by the action that originated the request.
        statusNode.setAttribute('aria-live', 'off');
        statusNode.setAttribute('aria-atomic', 'true');
        statusNode.hidden = true;
        host.append(statusNode);
        statusByControl.set(control, statusNode);
        return statusNode;
    }
    function reportChatError(response, message, statusNode = null) {
        if (response?.success === false)
            announceActionStatus(response.error || message, statusNode);
    }
    function emitWithChatError(event, payload, message, statusNode = captureActionStatusNode()) {
        hooks.emit(event, payload, response => reportChatError(response, message, statusNode));
    }
    return { announceActionStatus, captureActionStatusNode, reportChatError, emitWithChatError };
}
function chatDraft(input) {
    return String(input.value || '').trim();
}
function acknowledgeChat(input, text, response) {
    if (response?.success !== false && chatDraft(input) === text)
        input.value = '';
}
export function createChatSender({ getInput, canSend = () => true, send, schedule = setTimeout, cancel = clearTimeout, releaseMs = 8000, }) {
    let pending = null;
    function submit(input, text) {
        // A timed-out acknowledgement must never release or clear a newer send.
        const request = Symbol();
        pending = request;
        const release = schedule(() => {
            if (pending === request)
                pending = null;
        }, releaseMs);
        send(text, response => {
            if (pending !== request)
                return;
            cancel(release);
            pending = null;
            acknowledgeChat(input, text, response);
        });
    }
    return function onChatFormSubmit(event) {
        event?.preventDefault?.();
        const input = getInput();
        if (!input || pending)
            return false;
        const text = chatDraft(input);
        if (!text || !canSend())
            return false;
        submit(input, text);
        return true;
    };
}
