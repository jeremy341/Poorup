// Display exactly the public computer record, not the signed-in account.
import type { SubjectMatch } from "./profileHistory.js";

export interface ComputerProfileSubject {
  readonly id?: string;
  readonly name: string;
  readonly difficulty?: string;
  readonly gamesPlayed: number;
  readonly wins: number;
  readonly unlockedIds: ReadonlySet<string>;
  readonly matches: readonly SubjectMatch[];
}

interface ComputerReply {
  readonly success?: boolean;
  readonly error?: string;
  readonly profile?: {
    readonly id?: string;
    readonly name: string;
    readonly difficulty?: string;
    readonly gamesPlayed?: number | string | null;
    readonly wins?: number | string | null;
    readonly unlocked?: readonly { readonly achievementId: string }[] | null;
  } | null;
  readonly matches?: readonly SubjectMatch[] | null;
}

interface ComputerProfileHost {
  emit(event: "get-computer-profile", payload: { personaId: string }, callback: (response?: ComputerReply | null) => void): void;
  notice(message: string): void;
  showProfile(subject: ComputerProfileSubject): void;
}

export function createComputerProfile(host: ComputerProfileHost) {
  function openComputerProfile(personaId: string) {
    host.emit("get-computer-profile", { personaId }, (response) => {
      if (response?.success === false || !response?.profile) {
        host.notice(response?.error || "Computer player could not be opened.");
        return;
      }
      const { profile } = response;
      host.showProfile({
        id: profile.id,
        name: profile.name,
        difficulty: profile.difficulty,
        gamesPlayed: Number(profile.gamesPlayed) || 0,
        wins: Number(profile.wins) || 0,
        unlockedIds: new Set((Array.isArray(profile.unlocked) ? profile.unlocked : []).map(entry => entry.achievementId)),
        matches: Array.isArray(response.matches) ? response.matches : [],
      });
    });
  }

  return { openComputerProfile };
}
