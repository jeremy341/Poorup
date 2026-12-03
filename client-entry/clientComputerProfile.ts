// Composition for the checked public computer-profile request and projection.
import { createComputerProfile } from "../client-v2/src/desktop/computerProfile.js";

type ComputerProfileHooks = Parameters<typeof createComputerProfile>[0];

let hooks: ComputerProfileHooks = { emit: () => {}, showProfile: () => {}, notice: () => {} };

export function configureComputerProfile(next: Partial<ComputerProfileHooks>): void {
  hooks = { ...hooks, ...next };
}

export const { openComputerProfile } = createComputerProfile({
  emit: (...args) => hooks.emit(...args),
  showProfile: subject => hooks.showProfile(subject),
  notice: message => hooks.notice(message),
});
