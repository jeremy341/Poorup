import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Text-level contracts for the operations files that cannot run in this
// repository's unit environment: the deploy shell scripts, the Dockerfile, the
// GitHub workflows and the licence/font files. Each message says what the
// file must keep doing, so a failure reads as the behaviour that was lost.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Working copies on Windows check files out with CRLF; the contracts are about
// content, so every read normalises to LF.
const read = relative => readFileSync(path.join(root, relative), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const { parseEnvText } = require(path.join(root, 'scripts', 'loadEnvFile.cjs'));

// Environment contract: .env.example is the template the host copies,
// so it must parse under the loader and name every runtime variable.
const templateValues = parseEnvText(read('.env.example'), { source: '.env.example' });
assert.equal(templateValues.NODE_ENV, 'development', '.env.example parses with the bash-compatible loader');

const documented = new Set(read('.env.example').match(/POORUP_[A-Z0-9_]+/g));
// Variables read by server code that the template leaves out.
const NOT_IN_TEMPLATE = new Map([
  ['POORUP_TEST_RECONNECT_GRACE_MS', 'test-only reconnect grace override (NODE_ENV=test)'],
  ['POORUP_TRANSACTIONAL_ADAPTER_READY', 'PostgreSQL migration seam, inert in the single-process runtime'],
  ['POORUP_BOT_ADVISOR', 'alias of POORUP_BOT_BRAIN read by the advisor fallback; documented with the bot runtime'],
  ['POORUP_BOT_AI_DECISIONS', 'AI decision budget alias; documented with the AI budget work'],
  ['POORUP_AI_DECISIONS', 'AI decision budget; documented with the AI budget work'],
  ['POORUP_BOT_LIVE_AI', 'live-provider switch for the bot tournament CLI only'],
  ['POORUP_BOT_LIVE_AI_MAX_CALLS', 'live-provider call cap for the bot tournament CLI only'],
  ['POORUP_BOT_AI_SHADOW', 'shadow-AI evaluation switch for the bot tournament CLI only'],
  ['POORUP_BOT_EVAL_CALL_CAP', 'bot evaluation tuning for the tournament CLI only'],
  ['POORUP_BOT_EVAL_COUNT', 'bot evaluation tuning for the tournament CLI only'],
  ['POORUP_BOT_EVAL_SEEDS', 'bot evaluation tuning for the tournament CLI only'],
  ['POORUP_BOT_EVAL_STEP_LIMIT', 'bot evaluation tuning for the tournament CLI only']
]);

function serverSourceFiles() {
  const dir = path.join(root, 'server');
  return readdirSync(dir)
    .filter(name => name.endsWith('.js') && !/\.test\.js$/.test(name))
    .map(name => path.join(dir, name));
}

const runtimeNames = new Set();
for (const file of serverSourceFiles()) {
  for (const [name] of readFileSync(file, 'utf8').matchAll(/POORUP_[A-Z0-9_]+/g)) runtimeNames.add(name);
}
const undocumented = [...runtimeNames].filter(name => !documented.has(name) && !NOT_IN_TEMPLATE.has(name)).sort();
assert.deepEqual(undocumented, [], `server runtime variables missing from .env.example: ${undocumented.join(', ')}`);

// Deploy and drain scripts. They are
// not executed here (no Nest host); the contracts below pin the behaviour the
// reviewed text must keep. Syntax is checked by parsing only (bash -n).
const deploy = read('scripts/deploy-nest.sh');
const rollback = read('scripts/rollback-nest.sh');
const updater = read('scripts/nest-auto-update.sh');
const beginDrain = read('scripts/begin-drain.sh');
const endDrain = read('scripts/end-drain.sh');
const shellScripts = { 'deploy-nest.sh': deploy, 'rollback-nest.sh': rollback, 'nest-auto-update.sh': updater, 'begin-drain.sh': beginDrain, 'end-drain.sh': endDrain };

// Health gate: a host with no backup directory reports backupFresh:null
// and must pass; a configured host must report backupFresh:true.
assert.match(deploy, /backupConfigured":false/, 'the health gate accepts backupConfigured:false');
assert.match(deploy, /backups_ready "\$ready_body"/, 'the health gate uses the backup predicate, not a bare backupFresh:true match');

// Rollback restores the release id that the failed deploy overwrote.
assert.match(rollback, /PREVIOUS_SHA="\$\(basename "\$PREVIOUS_DIR"\)"/, 'rollback derives the previous release id');
assert.match(rollback, /POORUP_RELEASE_ID=\$PREVIOUS_SHA/, 'rollback stamps the previous release id before reloading');
assert.ok(rollback.indexOf('POORUP_RELEASE_ID=$PREVIOUS_SHA') < rollback.indexOf('pm2 startOrReload'), 'the stamp lands before the reload that reads it');

// A failed SHA is recorded so the updater stops retrying it.
assert.match(deploy, /failed-releases\/\$RELEASE_SHA/, 'a failed health gate records the SHA');
assert.ok(deploy.indexOf('failed-releases/$RELEASE_SHA') < deploy.indexOf('rollback-nest.sh"'), 'the failed SHA is recorded before the rollback runs');
assert.match(updater, /\$APP_ROOT\/shared\/failed-releases\/\$latest_sha/, 'the updater skips a recorded failed SHA');

// npm ci output is kept on the journal, so a failed install explains itself.
assert.doesNotMatch(updater, /npm ci[^\n]*2>&1/, 'npm ci output is not discarded');

// The updater does not delete every CI-uploaded archive at the start of a tick.
assert.doesNotMatch(updater, /rm -f \/tmp\/poorup-\*/, 'the updater does not glob-delete fresh /tmp archives');

// A drain that times out returns the parlor to normal before failing.
assert.match(deploy, /did not drain[\s\S]*?post_maintenance '\{"mode":"normal"\}'[\s\S]*?exit 1/, 'a drain timeout posts normal before exiting');

// Waiting lobbies are reported when the reload drops them.
assert.match(deploy, /waitingRooms/, 'the deploy reads the waiting-lobby count');

// The maintenance token never reaches curl through argv. The
// updater itself sends no token; it hands the token to deploy-nest.sh by env.
for (const [name, source] of Object.entries(shellScripts).filter(([name]) => name !== 'nest-auto-update.sh')) {
  assert.doesNotMatch(source, /-H "x-poorup-maintenance-token: /, `${name} passes the maintenance token through argv`);
  assert.match(source, /-H "@\$MAINTENANCE_HEADER"/, `${name} sends the token from a 0600 header file`);
}

// Every shell script parses (bash -n only reads the text; nothing is run).
// The text is normalised to LF and fed on stdin, so a CRLF working copy or a
// Windows-path-hostile bash (WSL stub) cannot fail the parse; a host without a
// usable bash skips it (CI runs Linux).
for (const [name] of Object.entries(shellScripts)) {
  const parsed = spawnSync('bash', ['-n'], { cwd: root, input: read(`scripts/${name}`), encoding: 'utf8' });
  if (parsed.error || (process.platform === 'win32' && parsed.status === 127)) {
    console.log(`skipped bash -n scripts/${name}: no usable bash on this host`);
    continue;
  }
  assert.equal(parsed.status, 0, `bash -n scripts/${name}: ${parsed.stderr || parsed.error?.message || ''}`);
}

function retryWithMissingNestArchive() {
  const temp = mkdtempSync(path.join(tmpdir(), 'poorup-nest-retry-'));
  const sha = '26249e302875ef7a2a9dde15be2193a045d062f2';
  const release = path.join(temp, 'releases', sha);
  const bin = path.join(temp, 'bin');
  try {
    mkdirSync(path.join(release, 'admin', 'dist'), { recursive: true });
    mkdirSync(path.join(release, 'server', 'typed'), { recursive: true });
    mkdirSync(bin);
    writeFileSync(path.join(release, 'package.json'), '{}');
    writeFileSync(path.join(release, 'server', 'server.js'), '');
    writeFileSync(path.join(release, 'server', 'typed', 'bootstrap.js'), '');
    writeFileSync(path.join(release, 'admin', 'dist', 'index.html'), 'already built');
    mkdirSync(path.join(release, 'scripts'));
    const installStart = deploy.indexOf('npm ci --omit=dev');
    const assetCheck = deploy.indexOf('public/client-v2-dist/entry.js');
    assert.ok(installStart > 0, 'isolate the real deploy preflight before installing anything');
    assert.ok(assetCheck > installStart, 'production assets are checked after their dependency build');
    assert.ok(deploy.indexOf('public/vendor/three-dice-r187/three.core.min.js') > installStart);
    assert.ok(deploy.indexOf('public/vendor/three-dice-r187/three.module.min.js') > installStart);
    const archiveGuard = deploy.slice(0, installStart);
    writeFileSync(path.join(release, 'scripts', 'deploy-nest.sh'), archiveGuard);
    const upstream = path.join(temp, 'upstream.tgz');
    const packed = spawnSync('tar', ['-czf', upstream, '-C', path.join(temp, 'releases'), sha], { encoding: 'utf8' });
    assert.equal(packed.status, 0, packed.stderr);
    writeFileSync(path.join(bin, 'git'), '#!/bin/bash\nprintf "%s\trefs/heads/main\n" "$FIXTURE_SHA"\n', { mode: 0o755 });
    writeFileSync(path.join(bin, 'npm'), '#!/bin/bash\nexit 0\n', { mode: 0o755 });
    writeFileSync(path.join(bin, 'curl'), '#!/bin/bash\nwhile [ "$#" -gt 1 ]; do\n  if [ "$1" = -o ]; then exec cp "$FIXTURE_ARCHIVE" "$2"; fi\n  shift\ndone\nexit 64\n', { mode: 0o755 });
    const retry = spawnSync('bash', [], {
      cwd: root,
      // Sandbox the updater's archive cleanup and output entirely inside this fixture.
      input: updater.replaceAll('/tmp', temp),
      timeout: 5000,
      encoding: 'utf8',
      env: {
        PATH: bin + path.delimiter + process.env.PATH,
        HOME: temp,
        APP_ROOT: temp,
        POORUP_MAINTENANCE_TOKEN: 'fixture-only',
        FIXTURE_SHA: sha,
        FIXTURE_ARCHIVE: upstream
      }
    });
    assert.equal(retry.status, 0, retry.stderr + retry.stdout);
    assert.match(retry.stdout, /Release already unpacked; reusing verified directory/);
    assert.equal(readFileSync(path.join(release, 'admin', 'dist', 'index.html'), 'utf8'), 'already built');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (process.platform === 'linux') retryWithMissingNestArchive();

// Workflow gates: a workflow_run deploy or undrain acts only
// on a push to main from this repository, so a fork pull request whose branch
// is named main cannot reach the production host.
const deployWorkflow = read('.github/workflows/deploy-nest.yml');
const undrainWorkflow = read('.github/workflows/maintenance.yml');
for (const [name, workflow] of [['deploy-nest.yml', deployWorkflow], ['maintenance.yml undrain job', undrainWorkflow]]) {
  assert.match(workflow, /workflow_run\.event == 'push'/, `${name} requires a push-triggered CI run`);
  assert.match(workflow, /workflow_run\.head_repository\.full_name == github\.repository/, `${name} requires the CI head repository to be this one`);
}
// Undrain returns to normal only when no newer CI run on main is still pending;
// that run's own drain governs maintenance.
assert.match(undrainWorkflow, /status != \\"completed\\"/, 'undrain counts pending newer CI runs on main');
assert.match(undrainWorkflow, /if: steps\.newer\.outputs\.skip != 'true'/, 'undrain skips the SSH step when a newer run is pending');
assert.match(undrainWorkflow, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/, 'undrain runs end-drain.sh from the default branch');

// CI tiers and gates.
const ci = read('.github/workflows/ci.yml');
// The text of one top-level job: from its header to the next job header.
const jobBody = name => {
  const start = ci.indexOf(`\n  ${name}:\n`);
  assert.notEqual(start, -1, `ci.yml defines the ${name} job`);
  const next = ci.slice(start + 1).search(/\n {2}[a-z][a-z-]*:\n/);
  return next === -1 ? ci.slice(start) : ci.slice(start, start + 1 + next);
};
assert.match(ci, /\[ "\$BASE_REF" = "testing" \]; then\s+tier=full/, 'gate-lane PRs (into testing) run the full battery; every other event, a push or promotion PR to main included, stays on the fast tier');
assert.match(jobBody('tree-check'), /if: needs\.plan\.outputs\.tier == 'fast'/, 'the tree check runs on the fast tier');
assert.match(jobBody('tree-check'), /HEAD\^\{tree\}/, 'the tree check proves main carries a byte-tested tree');
assert.match(jobBody('lint'), /node server\/docs-parity\.test\.js/, 'docs-only pull requests still run the docs parity suite');
assert.match(jobBody('lint'), /node server\/docsFeatureStatus\.test\.js/, 'docs-only pull requests still run the feature-status suite');
assert.match(jobBody('lint'), /npm run typecheck:tests/, 'the TypeScript test suites are type-checked (Node strips their types without checking them)');
assert.match(jobBody('boot'), /NODE_ENV=production[\s\S]*POORUP_ALLOWED_ORIGINS=[\s\S]*POORUP_DATA_DIR=[\s\S]*POORUP_BACKUP_DIR=[\s\S]*POORUP_HTTP_RATE_LIMIT=[\s\S]*POORUP_SOCKET_RATE_WINDOW_MS=/, 'boot smoke runs in production mode with its required directories and rate limits');
assert.match(ci, /^ {2}docker:\n[\s\S]*docker build[\s\S]*\/healthz/m,'a CI job builds the Docker image and smokes /healthz');
assert.match(jobBody('server-tests'), /c8 report[^\n]*--check-coverage/, 'coverage enforces its floors');
assert.match(jobBody('admin-desk'), /if: needs\.plan\.outputs\.tier == 'full'[\s\S]*admin-desk-run\.mjs/, 'the Desk browser fixtures run on the gate lane');

const pkg = JSON.parse(read('package.json'));
assert.match(pkg.scripts.lint, /eslint server scripts qa --max-warnings \d+/, 'lint covers scripts and qa with a warning ratchet');
assert.equal(pkg.dependencies['@typesafe-ai/sdk'], undefined, 'the unused @typesafe-ai/sdk dependency is removed');
assert.equal(pkg.dependencies.echarts, undefined, 'echarts is not a runtime dependency');
assert.equal(pkg.devDependencies.echarts, undefined, 'echarts is gone: every chart is drawn by the in-house SVG module');
assert.equal(pkg.devDependencies.uplot, undefined, 'uplot is gone: every chart is drawn by the in-house SVG module');
const lock = JSON.parse(read('package-lock.json'));
const lockRoot = lock.packages[''];
assert.deepEqual(lockRoot.dependencies, pkg.dependencies, 'the lockfile root dependencies match package.json');
assert.deepEqual(lockRoot.devDependencies, pkg.devDependencies, 'the lockfile root devDependencies match package.json');
assert.equal(lock.packages['node_modules/@typesafe-ai/sdk'], undefined, 'the lockfile drops the unused SDK package');

// The nightly 1,000-game campaign covers the pre-release lane (testing) as
// well as main, and it leaves a summary and a log artifact behind.
const campaign = read('.github/workflows/bot-campaign.yml');
assert.match(campaign, /ref: \[main, testing\]/, 'the nightly campaign runs on main and testing');
assert.match(campaign, /GITHUB_STEP_SUMMARY/, 'the nightly campaign writes a step summary');
assert.match(campaign, /uses: actions\/upload-artifact@v6[\s\S]*path: campaign\.log/, 'the nightly campaign uploads its log');

// Container: the data volume is owned by the runtime user, one VOLUME,
// a .dockerignore keeps live data and secrets out of the image, and the health
// check uses readiness so a draining container is not reported healthy.
const dockerfile = read('Dockerfile');
const [adminStage, buildStage, runStage] = dockerfile.split(/^FROM /m).slice(1);
assert.match(adminStage, / AS admin-build$/m, 'the independent Admin Desk compiler is named');
assert.match(adminStage, /COPY admin\/package\.json admin\/package-lock\.json[\s\S]*RUN npm run build/, 'Admin Desk dependencies and build stay isolated');
assert.match(buildStage, / AS parity-build$/m, 'the TypeScript/browser compiler is named');
assert.match(runStage, /^COPY --from=admin-build \/admin\/dist \.\/admin\/dist$/m, 'the optional Desk shell is available in the runtime image');
for (const directory of ['public', 'server', 'client-ts', 'client-v2', 'client-entry', 'scripts']) {
  assert.ok(buildStage.indexOf(`COPY ${directory} ./${directory}\n`) >= 0, `the compiler receives ${directory}`);
  assert.ok(buildStage.indexOf(`COPY ${directory} ./${directory}\n`) < buildStage.indexOf('RUN npm run build:server'), `${directory} is copied before compilation`);
}
assert.match(runStage, /^COPY --from=parity-build \/app\/public \.\/public$/m, 'the image serves the complete built browser tree');
assert.doesNotMatch(runStage, /^COPY public \.\/public$/m, 'a stale raw browser tree cannot replace the built tree');

assert.equal((dockerfile.match(/^VOLUME /gm) || []).length, 1, 'the Dockerfile declares one VOLUME');
// Production refuses to boot without positive rate limits, so the image must
// carry them (its first boot otherwise crash-loops).
for (const name of ['POORUP_HTTP_RATE_LIMIT', 'POORUP_HTTP_RATE_WINDOW_MS', 'POORUP_SOCKET_RATE_LIMIT', 'POORUP_SOCKET_RATE_WINDOW_MS']) {
  assert.match(dockerfile, new RegExp(`^ENV ${name}=\\d+$`, 'm'), `the image sets ${name} for production boot`);
}
// The data and backup directories are siblings under the mounted volume
// (a backup dir inside the data dir is refused by the production storage
// assertion, so the image must create both of them side by side) and the whole
// tree is owned by the runtime user.
assert.match(dockerfile, /mkdir -p [^\n]*\/var\/lib\/poorup\/(?:data|backups)[^\n]*\/var\/lib\/poorup\/(?:data|backups)[\s\S]*chown -R node:node \/var\/lib\/poorup/, 'the data and backup directories are created and owned by node');
assert.ok(dockerfile.indexOf('chown -R node:node') < dockerfile.indexOf('\nUSER node'), 'ownership is set before the USER switch');
assert.match(dockerfile, /HEALTHCHECK[\s\S]*\/readyz/, 'the container health check uses readiness');
const dockerignore = read('.dockerignore').split('\n').map(line => line.trim());
// `**/node_modules` (not a bare root entry) keeps admin/node_modules out of the image too.
for (const entry of ['server/data', 'server/backups', '.env*', '.git', '**/node_modules', 'qa-artifacts']) {
  assert.ok(dockerignore.includes(entry), `.dockerignore excludes ${entry}`);
}

// Licence and font credits.
const license = read('LICENSE');
assert.match(license, /^MIT License/, 'the repository carries an MIT LICENSE file');
assert.match(license, /Permission is hereby granted, free of charge/, 'the LICENSE file contains the MIT grant');
const fontCredits = read('public/assets/fonts/README.md');
for (const file of ['ibm-plex-mono-500.woff2', 'ibm-plex-mono-600.woff2', 'jersey15-regular.woff2', 'pixelify-sans-400.woff2', 'pixelify-sans-700.woff2', 'silkscreen-regular.ttf', 'dotgothic16-latin.woff']) {
  assert.ok(fontCredits.includes(file), `the font credits name ${file}`);
}

console.log('ops wiring: env template, deploy/drain, workflow, container, package and licence contracts pass');
