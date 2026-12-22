// Emit checked transitional controllers at their established public URLs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript-legacy';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check')) {
  throw new Error('Usage: node scripts/build-client-economy.mjs [--check]');
}
const check = spawnSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', 'client-ts/tsconfig.economy.json'], { cwd: root, stdio: 'inherit' });
if (check.error) throw check.error;
if (check.status !== 0) throw new Error(`Public client typecheck failed (${check.status ?? check.signal}).`);
const names = ['clientBankLoanUi', 'clientWalletUi', 'clientMarketUi', 'clientFinancingPreview', 'clientDealUi', 'clientSponsorshipUi', 'clientTradeModal', 'clientFinancingUi', 'clientTradeUi', 'clientFinanceRules', 'clientFinancingTransfer', 'clientFinancePresentation', 'clientDealHost', 'clientFinancingState', 'clientFinancingDeal', 'clientFinancingNegotiation', 'clientFinancingModal', 'clientTradeOfferDismissal', 'clientMarketCatalog', 'clientAuctionUi', 'clientDeedDetailUi', 'clientDeedRules', 'clientDeedsRender', 'clientFlightUi', 'clientCasinoUi', 'clientCasinoReel', 'clientGameModalsUi', 'clientDebtDecision', 'clientCardsRender', 'clientRailRender', 'clientRailEvents', 'clientRailBindings', 'clientMusicData', 'clientMusicPlayer', 'clientMaintenance', 'clientAccountRights', 'clientSurfaces', 'clientKeyboard', 'clientThemeData', 'clientThemeRender', 'clientTheme', 'clientBoardFeed', 'clientChatDock', 'clientSharedSurfaceBits', 'clientLogDrawer', 'clientNightShiftState', 'clientNightShiftArt', 'clientNightShiftEffects', 'clientNightShift', 'clientNightShiftPending', 'clientNightShiftSettlement', 'clientNightShiftServer', 'clientPopupUi', 'clientPanelMenu', 'clientSprites', 'clientAudioControls', 'clientSfx', 'dice/identity', 'design-v2/parlor-board-art', 'design-v2/parlor-player-pieces', 'design-v2/preview-loader', 'client-v2-loader', 'rulesSections', 'clientSocialControllers', 'clientResponsiveSocialSurfaces', 'clientSocialData', 'clientSocialToast', 'itemCatalog', 'clientParlorDropdown', 'clientRenderer', 'clientActionErrorCopy', 'clientMoney', 'clientPlayerRail', 'clientAdminConsole', 'clientAdminOps'];
names.push('clientShortcutPrefs', 'clientAnnouncer', 'clientCloseButton');
names.push('clientRequestController');
names.push('clientParlorPatrolFlag', 'playerRailMarks');
names.push('clientAdminAiProvider', 'clientSocialSurfaces');
names.push('clientTileInteraction', 'clientRailActivity', 'clientRailDeals');
const diceMathNames = ['dice/motion', 'dice/die-geometry'];
const dicePreviewNames = ['dice/renderer', 'dice/legacy-preview', 'dice/entry'];
const shared = JSON.parse(fs.readFileSync(path.join(root, 'client-entry/tsconfig.shared.json'), 'utf8'));
const sharedNames = new Set(shared.files.map(file => file.split('/').at(-1).replace(/\.ts$/, '')));
for (const name of [...names.filter(name => !sharedNames.has(name)), ...diceMathNames, ...dicePreviewNames]) {
  const relative = `client-ts/${name}.ts`;
  const options = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true };
  const compiled = ts.transpileModule(fs.readFileSync(path.join(root, relative), 'utf8'), { fileName: relative, compilerOptions: options, reportDiagnostics: true });
  if (compiled.diagnostics?.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(compiled.diagnostics, ts.createCompilerHost(options)));
  const banner = `// Generated from ${relative}. Do not edit directly.\n`;
  const output = compiled.outputText.startsWith('// ')
    ? compiled.outputText.replace(/^(\/\/[^\n]*\n)/, '$1' + banner)
    : banner + compiled.outputText;
  const target = path.join(root, 'public', `${name}.js`);
  if (args[0] === '--check') {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== output) throw new Error(`${target} differs from its source; run node scripts/build-client-economy.mjs`);
  } else {
    fs.writeFileSync(target, output);
  }
}
