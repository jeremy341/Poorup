// Generated from client-entry/clientComputerProfile.ts. Run npm run build:typed-clients.
// Composition for the checked public computer-profile request and projection.
import { createComputerProfile } from "./typed-client/desktop/computerProfile.js";
let hooks = { emit: () => { }, showProfile: () => { }, notice: () => { } };
export function configureComputerProfile(next) {
    hooks = { ...hooks, ...next };
}
export const { openComputerProfile } = createComputerProfile({
    emit: (...args) => hooks.emit(...args),
    showProfile: subject => hooks.showProfile(subject),
    notice: message => hooks.notice(message),
});
