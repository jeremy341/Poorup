// Characterization suite for botLogic.js: every decision table, threshold and phase ordering extracted from the original
// scheduleBotTurn inline chain is pinned with boundary values. Each assertion is checked against the pre-refactor
// expression it replaces (trade factor 1.1/0.8, contract 1.25/0.8, auction step/reserve/comfort, purchase reserve 120, build buffer 200).
import { finishBotChecks } from './botCaseFixtures.js';
import './botPolicyCases.js';
import './botTurnCases.js';
import './botStrategyCases.js';

const passed = await finishBotChecks();
console.log(`\n${passed} botLogic checks passed`);
