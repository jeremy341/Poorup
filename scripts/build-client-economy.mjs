// Emit checked economy controllers at their established public URLs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1 || (args[0] !== undefined && args[0] !== '--check')) {
  throw new Error('Usage: node scripts/build-client-economy.mjs [--check]');
}
const check = spawnSync(process.execPath, [path.join(root, 'node_modules/typescript/bin/tsc'), '-p', 'client-ts/tsconfig.economy.json'], { cwd: root, stdio: 'inherit' });
if (check.error) throw check.error;
if (check.status !== 0) throw new Error(`Economy typecheck failed (${check.status ?? check.signal}).`);
const names = ['clientBankLoanUi', 'clientWalletUi', 'clientMarketUi', 'clientFinancingPreview', 'clientDealUi', 'clientSponsorshipUi', 'clientTradeModal', 'clientFinancingUi', 'clientTradeUi'];
for (const name of names) {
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
