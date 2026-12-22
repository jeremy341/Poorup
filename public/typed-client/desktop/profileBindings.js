import { createProfileEditor } from "./profileEditor.js";
// Browser imports can refer to each other; defer their read until the first
// binding or action, and preserve the current navigation/notice hooks.
export function createProfileBindings(getDependencies) {
    let host = { showView: () => { }, notice: () => { } };
    let editor;
    function configureProfileBindings(hooks) {
        host = { ...host, ...hooks };
    }
    function getEditor() {
        return editor ??= createProfileEditor({
            ...getDependencies(),
            showView: view => host.showView(view),
            notice: (message, severity) => host.notice(message, severity),
        });
    }
    const bindProfileUi = () => getEditor().bindProfileUi();
    const openProfileEditor = (fromPhase, id, tab) => getEditor().openProfileEditor(fromPhase, id, tab);
    const closeProfileEditor = save => getEditor().closeProfileEditor(save);
    const showComputerProfile = subject => getEditor().showComputerProfile(subject);
    return { configureProfileBindings, bindProfileUi, openProfileEditor, closeProfileEditor, showComputerProfile };
}
