export function createComputerProfile(host) {
    function openComputerProfile(personaId) {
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
