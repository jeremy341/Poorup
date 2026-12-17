import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript-legacy';

const root = fileURLToPath(new URL('../', import.meta.url));
const optionsPath = join(root, 'client-entry/tsconfig.json');
const browserEntries = ['main', 'clientState', 'clientSanitize', 'clientSocketAdapter', 'clientSocketListeners', 'clientAccountIdentity', 'clientParlorBindings', 'gamePresentationTiming', 'gameActionIds', 'clientDom', 'clientAchievements', 'clientProfileAchievements', 'clientProfileRender', 'clientProfileHistory', 'clientStateSync', 'clientBoardRender'];
browserEntries.push('clientGameActions', 'clientLobbyAppearance', 'clientTileLabel');
browserEntries.push('clientHistoryFormat', 'clientHomeAmbient');
browserEntries.push('clientHomeEntryBindings', 'clientComputerProfile');
browserEntries.push('clientGameSave', 'clientHudRender');
browserEntries.push('clientTopNavRender', 'clientDesktopShell');
browserEntries.push('clientAnalytics', 'clientAnalyticsCharts');
browserEntries.push('clientRankingModel', 'clientRankingsView');
browserEntries.push('clientPlayerView', 'clientProfileStatistics');
browserEntries.push('clientGlobalEventRender', 'clientVoteKickUi');
browserEntries.push('clientRulesView', 'clientAboutUi');
browserEntries.push('clientChatView');
const shared = JSON.parse(readFileSync(join(root, 'client-entry/tsconfig.shared.json'), 'utf8'));
const sharedNames = new Set(shared.files.map(file => file.split('/').at(-1).replace(/\.ts$/, '')));
const runtimeLocal = new Set(browserEntries.map(name => './' + name + '.js'));

// Check the actual implementation against typed sources first. The emit
// writes only the owned browser files, never the imported JS/TS graph.
execFileSync(process.execPath, [
  join(root, 'node_modules/typescript/bin/tsc'), '-p', optionsPath,
], { cwd: root, stdio: 'inherit' });

const config = ts.readConfigFile(optionsPath, ts.sys.readFile);
assert(!config.error, ts.flattenDiagnosticMessageText(config.error?.messageText ?? '', '\n'));
const { options, errors } = ts.parseJsonConfigFileContent(config.config, ts.sys, join(root, 'client-entry'));
assert.equal(errors.length, 0);

// Runtime consumes the existing module URLs. In particular, do not bundle
// the typed graph twice or create another socket/import side effect.
function browserSpecifier(source) {
  if (runtimeLocal.has(source)) return source;
  const match = /^(?:\.\.\/)(public|client-ts|client-v2\/src\/(?:gameplay|desktop))\/(\w[\w.-]*\.js)$/.exec(source);
  assert(match, 'Unsupported browser entry dependency: ' + source);
  const [,owner,file] = match;
  const output = owner.startsWith('client-v2/') ? './typed-client/' + owner.split('/').at(-1) + '/' + file
    : './' + file;
  assert(ts.sys.fileExists(join(root, 'public', output)), 'Missing browser entry runtime module: ' + output);
  return output;
}
function isRuntimeImport(node) {
  if (!ts.isImportDeclaration(node)) return false;
  if (!ts.isStringLiteral(node.moduleSpecifier)) return false;
  return !node.importClause?.isTypeOnly;
}
function runtimeImports(context) {
  const { factory } = context;
  const visit = node => {
    if (isRuntimeImport(node)) {
      return factory.updateImportDeclaration(node, node.modifiers, node.importClause,
        factory.createStringLiteral(browserSpecifier(node.moduleSpecifier.text)), node.attributes);
    }
    if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) return ts.visitEachChild(node, visit, context);
      return factory.updateExportDeclaration(node, node.modifiers, node.isTypeOnly, node.exportClause,
        factory.createStringLiteral(browserSpecifier(node.moduleSpecifier.text)), node.attributes);
    }
    return ts.visitEachChild(node, visit, context);
  };
  return source => ts.visitNode(source, visit);
}

for (const name of browserEntries.filter(name => !sharedNames.has(name))) {
  const entryPath = join(root, 'client-entry', name + '.ts');
  const outputPath = join(root, 'public', name + '.js');
  const result = ts.transpileModule(readFileSync(entryPath, 'utf8'), {
    fileName: entryPath,
    compilerOptions: { ...options, allowJs: false, noEmit: false, allowImportingTsExtensions: false },
    reportDiagnostics: true,
    transformers: { before: [runtimeImports] },
  });
  assert.equal(result.diagnostics?.length ?? 0, 0);
  const emitted = '// Generated from client-entry/' + name + '.ts. Run npm run build:typed-clients.\n' + result.outputText;
  if (process.argv.includes('--check')) {
    assert(readFileSync(outputPath, 'utf8') === emitted, name + '.js is stale. Run npm run build:typed-clients and commit the generated files.');
  } else {
    writeFileSync(outputPath, emitted);
  }
}
