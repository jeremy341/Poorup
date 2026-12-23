// Stores written while Parlor Patrol existed must still load, lose exactly the
// Patrol data on the next write, and keep every other byte.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AccountStore } from './accountStore.js';
import { AchievementStore } from './achievementStore.js';
import { SocialStore } from './socialStore.js';
import { RetiredAccountStore } from './retiredAccountStore.js';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'poorup-retired-patrol-'));
const file = name => path.join(directory, name);
// The stores write compact JSON with a trailing newline.
const bytes = value => `${JSON.stringify(value)}\n`;
const write = (name, value) => fs.writeFileSync(file(name), bytes(value));
const read = name => fs.readFileSync(file(name), 'utf8');

const DATE = '2026-09-10T10:00:00.000Z';
const PATROL_IDS = ['patrol-rookie', 'patrol-regular', 'patrol-ace', 'clean-run'];
const stats = {
  gamesPlayed: 7, wins: 3, bankruptcies: 1, auctionWins: 4, rentCollected: 900, eventSurvival: 2,
  casinoNet: -40, marketProfit: 25, playerLoansGiven: 1, playerLoansRepaid: 1, playerLoanDefaults: 0,
  equityDeals: 2, bankLoansTaken: 1, bankLoanRepayments: 1, bankLoanDefaults: 0,
};
const account = {
  id: 'acct_old_patrol', username: 'oldplayer', displayName: 'Old Player', color: '#286ea1', avatarGrid: null,
  passwordSalt: 'aa'.repeat(16), passwordHash: 'bb'.repeat(32), stats, history: [],
  achievements: [{ id: 'first-deed', unlockedAt: DATE }, { id: 'all-in', unlockedAt: DATE }],
  matchHistory: [], recordedMatchIds: ['match_1'], consumedPasswordResetGeneration: 0,
  privacy: { history: 'friends', achievements: 'friends', friendRequests: 'everyone', roomInvites: 'friends' },
  recentClearedAt: null, createdAt: DATE, inventory: { keptUnknownField: true },
};
const oldAccount = {
  ...account,
  stats: { ...stats, patrolBest: 300, patrolAceRuns: 3, patrolVerifiedBest: 500, patrolVerifiedAceRuns: 4 },
  achievements: [
    account.achievements[0],
    ...PATROL_IDS.map(id => ({ id, unlockedAt: DATE })),
    account.achievements[1],
  ],
  pendingPatrolAchievementSettlements: [{ id: 'run-1', score: 90, aceRuns: 1, cleanRun: true }],
};

const award = (achievementId, gameId) => ({
  accountId: account.id, achievementId, gameId, eventSequence: null, unlockedAt: DATE, evidenceHash: null,
});
const awards = [award('first-deed', 'match_1'), award('all-in', 'match_1')];
const oldAwards = [awards[0], ...PATROL_IDS.map(id => award(id, 'patrol_run-1')), awards[1]];

const notice = (id, kind, title) => ({ id, kind, title, body: 'Body', createdAt: DATE, readAt: null, metadata: {} });
const social = notifications => ({
  friendships: [], blocks: [], invites: [], reports: [],
  notifications: { [account.id]: notifications }, requestCooldowns: [],
});
const keptNotices = [
  notice('n1', 'achievement-unlocked', 'FIRST DEED'),
  // Only achievement notices are matched by title.
  notice('n2', 'system', 'CLEAN RUN'),
];
const oldNotices = [
  keptNotices[0],
  ...['PATROL ROOKIE', 'PATROL REGULAR', 'PATROL ACE', 'CLEAN RUN'].map((title, index) => notice(`p${index}`, 'achievement-unlocked', title)),
  keptNotices[1],
];

const standing = { games: 5, wins: 2, points: 410, lastMatchAt: DATE };
const season = row => [{ id: 's1', standings: { [account.id]: row }, claims: { [account.id]: ['reward-gold'] } }];
const cosmetics = { [account.id]: { tokens: 12, owned: ['badge-gold'], equipped: { badge: 'badge-gold' } } };

try {
  write('accounts.json', [oldAccount]);
  write('achievements.json', oldAwards);
  write('social.json', social(oldNotices));
  write('seasons.json', season({ ...standing, patrolBest: 500 }));
  write('cosmetics.json', cosmetics);

  const accounts = new AccountStore(file('accounts.json'));
  assert.equal(accounts.rejectedCount, 0);
  const loaded = accounts.getAccountById(account.id);
  assert.deepEqual(loaded.stats, stats);
  assert.deepEqual(loaded.achievements, account.achievements);
  assert.equal(Object.hasOwn(loaded, 'pendingPatrolAchievementSettlements'), false);
  accounts.persist();
  assert.equal(read('accounts.json'), bytes([account]), 'only the Patrol data leaves the account file');

  const achievements = new AchievementStore(file('achievements.json'));
  assert.deepEqual(achievements.listForAccount(account.id), awards);
  achievements.persist();
  assert.equal(read('achievements.json'), bytes(awards));

  const socialStore = new SocialStore(file('social.json'));
  socialStore.persist();
  assert.equal(read('social.json'), bytes(social(keptNotices)));

  const retired = new RetiredAccountStore({ seasonsPath: file('seasons.json'), cosmeticsPath: file('cosmetics.json') });
  assert.equal(read('seasons.json'), bytes(season(standing)), 'standings, points and claimed rewards stay');
  assert.equal(read('cosmetics.json'), bytes(cosmetics));
  assert.deepEqual(retired.exportForAccount(account.id).seasons[0].standing, standing);

  assert.deepEqual(fs.readdirSync(directory).sort(),
    ['accounts.json', 'achievements.json', 'cosmetics.json', 'seasons.json', 'social.json'],
    'nothing was quarantined or set aside');

  // An unreadable legacy file is left alone for export and purge to report.
  fs.writeFileSync(file('seasons.json'), '{broken');
  assert.doesNotThrow(() => new RetiredAccountStore({ seasonsPath: file('seasons.json') }));
  assert.equal(read('seasons.json'), '{broken');
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
console.log('retired Patrol data tests: passed');
