import { createProfileEditor } from "./profileEditor.js";

type ProfileEditor = ReturnType<typeof createProfileEditor>;
type ProfileEditorHost = Parameters<typeof createProfileEditor>[0];
type ProfileHooks = Pick<ProfileEditorHost, "showView" | "notice">;
type ProfileDependencies = Omit<ProfileEditorHost, keyof ProfileHooks>;

// Browser imports can refer to each other; defer their read until the first
// binding or action, and preserve the current navigation/notice hooks.
export function createProfileBindings(getDependencies: () => ProfileDependencies) {
  let host: ProfileHooks = { showView: () => {}, notice: () => {} };
  let editor: ProfileEditor | undefined;

  function configureProfileBindings(hooks: Partial<ProfileHooks>) {
    host = { ...host, ...hooks };
  }

  function getEditor() {
    return editor ??= createProfileEditor({
      ...getDependencies(),
      showView: view => host.showView(view),
      notice: (message, severity) => host.notice(message, severity),
    });
  }

  const bindProfileUi: ProfileEditor["bindProfileUi"] = () => getEditor().bindProfileUi();
  const openProfileEditor: ProfileEditor["openProfileEditor"] = (fromPhase, id, tab) => getEditor().openProfileEditor(fromPhase, id, tab);
  const closeProfileEditor: ProfileEditor["closeProfileEditor"] = save => getEditor().closeProfileEditor(save);
  const showComputerProfile: ProfileEditor["showComputerProfile"] = subject => getEditor().showComputerProfile(subject);
  return { configureProfileBindings, bindProfileUi, openProfileEditor, closeProfileEditor, showComputerProfile };
}
