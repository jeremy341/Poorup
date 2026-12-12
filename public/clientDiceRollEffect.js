import { createDiceRollAnnouncer } from "./typed-client/gameplay/diceEffects.js";
export { createDiceRollSequenceTracker } from "./typed-client/gameplay/diceEffects.js";

export const showDiceRollTotal = createDiceRollAnnouncer(() => document, () => window);
