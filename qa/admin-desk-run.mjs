// Single launcher for the Admin Desk QA lane. It allocates one free loopback port and throwaway
// data/backup directories, then passes them to every Playwright worker so no project gets a different
// base URL and no test ever reads real user data.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poorup-admin-qa-data-'));
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poorup-admin-qa-backups-'));
const port = Number(process.env.POORUP_ADMIN_QA_PORT || 0) || await freePort();

const env = {
  ...process.env,
  POORUP_ADMIN_QA_PORT: String(port),
  POORUP_DATA_DIR: dataDir,
  POORUP_BACKUP_DIR: backupDir,
  POORUP_ADMIN_UI: 'desk',
  POORUP_VISUAL_CAPTURE_DIR: process.env.POORUP_VISUAL_CAPTURE_DIR || path.join(repoRoot, 'qa-artifacts', 'admin-desk'),
};

console.log(`Admin Desk QA: port ${port}, data ${dataDir}, backups ${backupDir}`);
const playwright = path.join(repoRoot, 'node_modules', '@playwright', 'test', 'cli.js');
const result = spawnSync(process.execPath, [playwright, 'test', '-c', 'qa/admin-desk.playwright.config.js', ...process.argv.slice(2)], {
  cwd: repoRoot,
  env,
  stdio: 'inherit',
});

fs.rmSync(dataDir, { recursive: true, force: true });
fs.rmSync(backupDir, { recursive: true, force: true });
process.exit(result.status ?? 1);
