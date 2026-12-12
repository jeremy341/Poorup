// Generated from client-v2/src/gameplay; do not edit.
const SERVER_SETTING_KEYS = {
    rulesProfile: 'rulesProfile', playerFinance: 'playerFinance', maxPlayers: 'maxPlayers',
    startingCash: 'startingCash', vacationPool: 'vacationCash', auction: 'auction',
    noRentInJail: 'noRentWhileInPrison', trading: 'trading', doubleGo: 'doubleGo',
    bankruptMode: 'bankruptMode', bankLoans: 'bankLoans', bankLoanSeverity: 'bankLoanSeverity',
    globalEvents: 'globalEvents', casino: 'casino', flights: 'flights', bankAccountUpgrades: 'bankAccountUpgrades',
    itemRewards: 'itemRewards', market: 'market', bots: 'bots', botBrain: 'botBrain', botDifficulty: 'botDifficulty',
    rulesetOverrides: 'rulesetOverrides', boardVariant: 'boardVariant', marketComplexity: 'marketComplexity',
};
function isServerSetting(key) {
    return Object.hasOwn(SERVER_SETTING_KEYS, key);
}
/** Optimistic lobby controls send a typed setting key; authority and
 * validation stay on the server. An old rejection must not roll back a newer
 * click or undo a snapshot which has already superseded its optimistic value. */
export function createTableSettingsBridge(state, hooks) {
    function snapshotSettings() {
        const previousSettings = {
            ...state.settings,
            rulesetOverrides: Array.isArray(state.settings.rulesetOverrides)
                ? state.settings.rulesetOverrides.map(entry => ({ ...entry })) : [],
        };
        const previousRuleset = state.ruleset;
        const previousBoardVariant = state.boardVariant;
        return { previousSettings, previousRuleset, previousBoardVariant };
    }
    return function updateServerSetting(key, value, onResult) {
        const settled = typeof onResult === 'function' ? onResult : null;
        const previous = snapshotSettings();
        state.settings[key] = value;
        if (!isServerSetting(key)) {
            settled?.({ success: true });
            return;
        }
        hooks.emit('set-setting', { key: SERVER_SETTING_KEYS[key], value }, settingResult => {
            const currentSettings = state.settings;
            if (settingResult?.success === false && Object.is(currentSettings[key], value)) {
                const { previousSettings, previousRuleset, previousBoardVariant } = previous;
                currentSettings[key] = previousSettings[key];
                if (key === 'rulesetOverrides') {
                    state.settings.rulesetOverrides = previousSettings.rulesetOverrides;
                    state.ruleset = previousRuleset;
                }
                if (key === 'boardVariant')
                    state.boardVariant = previousBoardVariant;
                hooks.notice(settingResult.error || 'That table setting was rejected.');
                hooks.renderLobbyRail();
            }
            settled?.(settingResult);
        });
    };
}
