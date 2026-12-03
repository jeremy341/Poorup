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
export function createChatSender({ getInput, canSend = () => true, send, schedule = setTimeout, cancel = clearTimeout, releaseMs = 8000, }) {
    let pending = false;
    const draft = (input) => input ? String(input.value || '').trim() : '';
    return function onChatFormSubmit(event) {
        event?.preventDefault?.();
        const input = getInput();
        const text = draft(input);
        if (!input || pending || !text || !canSend())
            return false;
        pending = true;
        // A missing ACK does not keep the composer locked; an explicit rejection
        // or a newer draft is never erased by an earlier submission.
        const release = schedule(() => { pending = false; }, releaseMs);
        send(text, response => {
            cancel(release);
            pending = false;
            if (response?.success !== false && draft(input) === text)
                input.value = '';
        });
        return true;
    };
}
