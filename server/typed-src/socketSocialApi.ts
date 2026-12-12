// The social and achievement side of the socket layer, as functions bound to their stores: rate buckets, the social summary projection,
// public player cards, notifications, verified achievements and patrol run bookkeeping. socketRuntime.js wires an instance into the room lifecycle
// (recordRoomStats settles matches through recordVerifiedAchievement), and serverSocketSocial.js registers the wire handlers on top.
import crypto from 'crypto';
import { PARLOR_PATROL_ENABLED } from './accountStore.js';
import { listMatchRecordsForAccount } from './matchHistoryAdapter.js';
import { patrolRunRetentionExpired } from './patrolRunRetention.js';
import { resolveAccount } from '../socketHandlerSupport.js';
import { parseCookieHeader, SESSION_COOKIE_NAME } from './sessionStore.js';

import type { IncomingHttpHeaders } from 'node:http';
import type { AccountStore } from './accountStore.js';
import type { AccountRecord, AvatarGrid, MatchParticipant, MatchRecord } from './accountTypes.js';
import type { AchievementStore } from './achievementStore.js';
import type { MatchStore } from './matchStore.js';
import type { SocialStore } from './socialStore.js';
import type { createSessionStore } from './sessionStore.js';

type Data = Record<string, unknown>;
type Socket = {
  data: { accountId?: string | null; sessionTokenHash?: string | null; sessionId?: string | null };
  handshake?: { headers?: IncomingHttpHeaders };
  request?: { headers?: IncomingHttpHeaders };
  emit(event: string, value: unknown): unknown;
};
type SocketHub = {
  sockets: { sockets: ReadonlyMap<string, Socket> };
  emit(event: string, value: unknown): unknown;
};
type Accounts = Pick<AccountStore, 'sessionAccount' | 'accountForSessionHash' | 'sessionTokenHashFor' | 'getAccountById' | 'getPublicAccountById' | 'getPublicPlayerCard' | 'getMatchHistory' | 'getRecentClearedAt' | 'recordAchievement' | 'listAccounts' | 'getPendingPatrolAchievementSettlements' | 'completePatrolAchievementSettlement'>;
type SocialDependencies = {
  io: SocketHub;
  accountStore: Accounts;
  socialStore: Pick<SocialStore, 'addNotification' | 'listFor' | 'friendshipIndex' | 'friendshipBetween' | 'areBlocked'>;
  matchStore?: Pick<MatchStore, 'listForAccount' | 'listAll'> | null;
  achievementStore: Pick<AchievementStore, 'unlock' | 'remove' | 'listForAccount' | 'recoveryCandidatesFromAnnotatedMatch'>;
  sessionStore?: Pick<ReturnType<typeof createSessionStore>, 'resolve' | 'snapshot' | 'hasSession'> | null;
  setTimeoutFn?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: typeof clearTimeout;
  setIntervalFn?: (callback: () => void, delay: number) => ReturnType<typeof setInterval>;
  clearIntervalFn?: typeof clearInterval;
};
type AccountId = AccountRecord['id'];
type Graph = ReturnType<SocialStore['friendshipIndex']>;
type Invite = ReturnType<SocialStore['listFor']>['invites'][number];
type RecentPlayer = { id: string; username: string; displayName: string; color: string; avatarGrid: AvatarGrid; lastPlayedAt?: string; matchId?: string | null };
type RecentContext = { seen: Set<string>; list: RecentPlayer[]; accountId: AccountId };
type PlayerCardContext = { readonly accountId: AccountId; readonly viewerId: AccountId | null; readonly graph: Graph | null };
type Candidate = {
  accountId: AccountId;
  achievementId: string;
  title?: string;
  rarity?: string;
  body?: string;
  unlockedAt?: string | null;
  suppressPublicAnnouncement?: boolean;
};
type Award = ReturnType<AchievementStore['listForAccount']>[number];
type ReconciliationCounts = { scanned: number; repaired: number; failed: number };
type PendingPatrolSettlement = ReturnType<Accounts['getPendingPatrolAchievementSettlements']>[number];
type Unlock = ReturnType<AchievementStore['unlock']>;
type RetryTimer = { timer: ReturnType<typeof setTimeout> | null; attempt: number };
type MirrorRetry = RetryTimer & { accountId: AccountId; record: Award };
type Retry = (RetryTimer & { candidate: Candidate; gameId: string | null | undefined }) | MirrorRetry;
type Player = { id: string; accountId?: string | null };
type PatrolRun = {
  accountId: AccountId;
  socketId: string;
  ended?: boolean;
  endedAt?: number;
  pausedAt?: number | null;
  pausedTotal?: number;
  initialWaiting?: boolean;
  settlementPending?: boolean;
  submitted?: boolean;
  timer?: ReturnType<typeof setTimeout> | null;
};
type CompletedPatrolRun = {
  accountId: AccountId;
  result: Data;
  completedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
};

function errorMessage(error: unknown) {
  return (error as { message?: unknown } | null)?.message || 'unknown error';
}

const SOCIAL_RATE_WINDOW_MS = 60 * 1000;
const SOCIAL_RATE_LIMIT = 30;
const SOCIAL_RATE_KEY_CAP = 50_000;
const CHAT_COOLDOWN_MS = 500;
const MYTHICAL_ANNOUNCEMENT_KEYS_CAP = 500;
const UNDELIVERED_ANNOUNCEMENT_CAP = 500;
const VERIFIED_ACHIEVEMENT_RETRY_DELAYS_MS = [1000, 5000, 15000, 30000, 60000];
const VERIFIED_ACHIEVEMENT_RETRY_CAP = 500;
const ACHIEVEMENT_RECONCILIATION_INTERVAL_MS = 60_000;
const SECRET_ACHIEVEMENT_IDS = new Set([
  'bubble-survivor', 'short-the-street', 'no-floor', 'moral-hazard',
  'grounded-tourist', 'stagflation-trader', 'compromised-council',
  'double-headline', '41st-tile', 'null-player', 'black-ledger'
]);

function recentTimestamps(buckets: Map<string, number[]>, key: string) {
  const now = Date.now();
  const stored = buckets.get(key) || [];
  return stored.filter(timestamp => now - timestamp < SOCIAL_RATE_WINDOW_MS);
}

function createSocialApi(deps: SocialDependencies) {
  const { io, accountStore, socialStore, matchStore, achievementStore, sessionStore } = deps;
  const setTimeoutFn = deps.setTimeoutFn || setTimeout;
  const clearTimeoutFn = deps.clearTimeoutFn || clearTimeout;
  const setIntervalFn = deps.setIntervalFn || setInterval;
  const clearIntervalFn = deps.clearIntervalFn || clearInterval;
  const chatLastSent = new Map<string, number>();
  const patrolRuns = new Map<string, PatrolRun>();
  const completedPatrolRuns = new Map<string, CompletedPatrolRun>();
  const socialRateBuckets = new Map<string, number[]>();
  let lastRateSweepAt = 0;
  const mythicalAnnouncementKeys = new Set<string>();
  const undeliveredAnnouncements = new Set<string>();
  const verifiedAchievementRetries = new Map<string, Retry>();
  let achievementReconciliationInterval: ReturnType<typeof setInterval> | null = null;

  // Keys are one per account (or client address) and action, and a key that is
  // never used again would otherwise stay for the process lifetime. A bucket is
  // kept in timestamp order, so its last entry says whether the window is over.
  function sweepRateBuckets(at: number) {
    if (at - lastRateSweepAt < SOCIAL_RATE_WINDOW_MS) return;
    lastRateSweepAt = at;
    for (const [key, stamps] of socialRateBuckets) {
      if (!stamps.length || at - stamps[stamps.length - 1] >= SOCIAL_RATE_WINDOW_MS) socialRateBuckets.delete(key);
    }
  }

  function allowSocialAction(accountId: AccountId, action: string) {
    if (!accountId) return false;
    const at = Date.now();
    sweepRateBuckets(at);
    const key = `${accountId}:${action}`;
    // A new key while the table is full of live windows is refused rather than evicting a live one: an eviction would hand that identity
    // a fresh budget. Anonymous keys come from client addresses, so this is where address rotation would otherwise grow the map.
    if (!socialRateBuckets.has(key) && socialRateBuckets.size >= SOCIAL_RATE_KEY_CAP) return false;
    const recent = recentTimestamps(socialRateBuckets, key);
    if (recent.length >= SOCIAL_RATE_LIMIT) {
      socialRateBuckets.set(key, recent);
      return false;
    }
    recent.push(at);
    socialRateBuckets.set(key, recent);
    return true;
  }

  function allowAnonymousAction(identity: unknown, action: string) {
    const key = String(identity || '').trim().slice(0, 120);
    if (!key) return false;
    return allowSocialAction('anon:' + key, action);
  }

  function socketCookie(socket: Socket) {
    const header = socket.handshake?.headers?.cookie || socket.request?.headers?.cookie || '';
    return parseCookieHeader(header)[SESSION_COOKIE_NAME];
  }

  function sessionForSocket(socket: Socket) {
    const sessionId = socket.data?.sessionId;
    const current = sessionStore?.resolve?.(socketCookie(socket));
    if (current) return current;
    if (!sessionId) return null;
    return sessionStore?.snapshot?.().find(entry => entry?.sessionId === sessionId);
  }

  function accountForSocket(socket: Socket, payload: Data = {}) {
    const resolved = resolveAccount(accountStore, socket, payload);
    if (resolved || Object.prototype.hasOwnProperty.call(payload, 'sessionToken')) return resolved;
    const session = sessionForSocket(socket);
    if (!session?.accountId) return null;
    const account = accountStore.getAccountById(session.accountId);
    if (account) socket.data.accountId = account.id;
    return account;
  }

  // A socket keeps its account binding until a call fails to authenticate, so a revoked or rotated session would keep receiving private
  // pushes. Each push re-checks the credentials the socket authenticated with (a live bearer or cookie session is enough). A socket
  // holding neither has nothing to re-check and is left as it was.
  function socketSessionStillValid(candidate: Socket, accountId: AccountId) {
    const data = candidate.data || {};
    if (!data.sessionTokenHash && !data.sessionId) return true;
    if (data.sessionTokenHash && accountStore.accountForSessionHash?.(data.sessionTokenHash, accountId)) return true;
    return Boolean(data.sessionId && sessionStore?.hasSession?.(data.sessionId, accountId));
  }

  function socketsForAccount(accountId: AccountId) {
    if (!accountId) return [];
    return [...io.sockets.sockets.values()].filter(candidate => {
      if (candidate.data?.accountId !== accountId) return false;
      if (socketSessionStillValid(candidate, accountId)) return true;
      candidate.data.accountId = null;
      candidate.data.sessionTokenHash = null;
      return false;
    });
  }

  function notifyAccount(accountId: AccountId, notification: Data) {
    if (!accountId) return;
    socialStore.addNotification(accountId, notification);
    socketsForAccount(accountId).forEach(candidate => candidate.emit('social-notification', notification));
  }

  function emitSocialUpdate(accountId: AccountId) {
    const social = socialSummary(accountId);
    socketsForAccount(accountId).forEach(candidate => candidate.emit('social-update', social));
  }

  function socialSummary(accountId: AccountId) {
    const raw = socialStore.listFor(accountId);
    // Built once per summary so each card is O(its own friends) instead of a
    // fresh scan of every friendship row (undefined falls back to per-card scans).
    const graph = socialStore.friendshipIndex?.();
    return {
      friends: raw.friends.map(id => publicPlayerCard(id, accountId, graph)).filter(Boolean),
      requests: raw.requests.map(request => ({ ...request, from: publicPlayerCard(request.requesterId, accountId, graph) })).filter(request => request.from),
      outgoing: raw.outgoing.map(request => ({ ...request, to: publicPlayerCard(request.addresseeId, accountId, graph) })).filter(request => request.to),
      invites: raw.invites.map(invite => withInviteSender(invite, accountId, graph)).filter(invite => invite.sender),
      notifications: raw.notifications,
      recentPlayers: recentPlayers(accountId).slice(0, 20)
    };
  }

  function withInviteSender(invite: Invite, accountId: AccountId, graph: Graph | null = null) {
    return { id: invite.id, roomName: invite.roomName, visibility: invite.visibility, expiresAt: invite.expiresAt, sender: publicPlayerCard(invite.senderId as string, accountId, graph) };
  }

  // Everyone the account shared a table with inside the recency window, in
  // match order, deduped by account. Shared by the social summary and the
  // get-recent-players ack.
  function recentPlayers(accountId: AccountId) {
    const seen = new Set<string>();
    const list: RecentPlayer[] = [];
    fallbackMatchRecords(accountId)
      .filter(record => Date.parse(record.completedAt || '') >= recentCutoff(accountId))
      .forEach(record => {
        // A legacy record can reach the store without a participants array.
        const participants = Array.isArray(record?.participants) ? record.participants : [];
        participants.forEach(participant => addRecentPlayer({ seen, list, accountId }, record, participant));
      });
    return list;
  }

  function addRecentPlayer(context: RecentContext, record: MatchRecord, participant: MatchParticipant | null) {
    if (!participant?.accountId) return;
    if (participant.accountId === context.accountId) return;
    if (context.seen.has(participant.accountId)) return;
    const player = accountStore.getPublicAccountById(participant.accountId);
    if (!player) return;
    // A deactivated account and a blocked player are not recent opponents.
    if (player.accountDeactivated === true) return;
    if (socialStore.areBlocked?.(context.accountId, participant.accountId)) return;
    context.seen.add(participant.accountId);
    context.list.push({
      id: player.id,
      username: player.username,
      displayName: player.displayName,
      color: player.color,
      avatarGrid: player.avatarGrid,
      lastPlayedAt: record.completedAt,
      matchId: record.matchId
    });
  }

  function fallbackMatchRecords(accountId: AccountId) {
    return listMatchRecordsForAccount({ accountId, accountStore, matchStore: matchStore ?? undefined });
  }

  function recentCutoff(accountId: AccountId) {
    const clearedAt = accountStore.getRecentClearedAt(accountId) || '';
    return Math.max(Date.now() - 30 * 24 * 60 * 60 * 1000, Date.parse(clearedAt) || 0);
  }

  function deactivatedPlayerCard(target: AccountRecord | null, context: PlayerCardContext) {
    if (target?.accountDeactivated !== true) return null;
    if (context.viewerId === context.accountId) return null;
    return {
      id: target.username,
      username: target.username,
      displayName: 'ACCOUNT DEACTIVATED',
      color: '#5c5033',
      avatarGrid: null,
      accountDeactivated: true,
      stats: { gamesPlayed: 0, wins: 0 },
      achievements: [],
      history: []
    };
  }

  function viewerCanSeeFriendAchievements(target: AccountRecord | null, context: PlayerCardContext) {
    const { accountId, viewerId, graph } = context;
    if (!viewerId) return false;
    if (viewerId === accountId) return false;
    if (target?.privacy?.achievements === 'private') return false;
    return (graph || socialStore).friendshipBetween(viewerId, accountId)?.status === 'accepted';
  }

  function withMutualFriends(card: NonNullable<ReturnType<Accounts['getPublicPlayerCard']>>, context: PlayerCardContext) {
    const { accountId, viewerId } = context;
    if (!viewerId) return card;
    if (viewerId === accountId) return card;
    return { ...card, mutualFriends: countMutualFriends({ ...context, viewerId }) };
  }

  function publicPlayerCard(accountId: AccountId, viewerId: AccountId | null = null, graph: Graph | null = null) {
    return buildPublicPlayerCard({ accountId, viewerId, graph });
  }

  function buildPublicPlayerCard(context: PlayerCardContext) {
    const { accountId, viewerId } = context;
    const target = accountStore.getAccountById(accountId);
    const inactiveCard = deactivatedPlayerCard(target, context);
    if (inactiveCard) return inactiveCard;
    const card = accountStore.getPublicPlayerCard(accountId, {
      includeAchievements: viewerId === accountId || viewerCanSeeFriendAchievements(target, context),
      owner: viewerId === accountId
    });
    if (!card) return card;
    return withMutualFriends(card, context);
  }

  function countMutualFriends({ viewerId, accountId, graph }: PlayerCardContext & { readonly viewerId: AccountId }) {
    if (graph) {
      const viewerSet = graph.friendIdsOf(viewerId);
      const targetSet = graph.friendIdsOf(accountId);
      const [small, large] = viewerSet.size <= targetSet.size ? [viewerSet, targetSet] : [targetSet, viewerSet];
      let shared = 0;
      for (const id of small) if (large.has(id)) shared += 1;
      return shared;
    }
    const viewerFriends = new Set(socialStore.listFor(viewerId).friends);
    const targetFriends = new Set(socialStore.listFor(accountId).friends);
    return [...viewerFriends].filter(id => targetFriends.has(id)).length;
  }

  // A retry is abandoned once the account is gone, deactivated or pending deletion.
  // Returns the final outcome to report, or null to keep retrying.
  function retryStopOutcome(candidate: Candidate) {
    if (typeof accountStore.getAccountById !== 'function') return null;
    let account;
    try {
      account = accountStore.getAccountById(candidate.accountId);
    } catch (error) {
      console.error('Achievement retry account lookup failed:', errorMessage(error));
      return { retryable: true, created: false };
    }
    if (!account || account.accountDeactivated === true || account.deletionRequestedAt) return { retryable: false, created: false };
    return null;
  }

  // Wrapped in an object so a successful unlock is never confused with a failure.
  function tryUnlockVerifiedAchievement(candidate: Candidate, gameId: string | null | undefined, unlockKey: string) {
    try {
      return {
        unlock: achievementStore.unlock({
          accountId: candidate.accountId,
          achievementId: candidate.achievementId,
          gameId,
          eventSequence: unlockKey,
          evidenceHash: crypto.createHash('sha256').update(unlockKey).digest('hex'),
          ...(typeof candidate.unlockedAt === 'string' ? { unlockedAt: candidate.unlockedAt } : {})
        })
      };
    } catch (error) {
      // A failed persist rolls the unlock back; it must not abort the settlement.
      console.error('Achievement unlock failed:', errorMessage(error));
      return null;
    }
  }

  function mirrorAchievementToAccount(candidate: Candidate, unlock: Unlock) {
    return accountStore.recordAchievement(candidate.accountId, {
      id: unlock.record!.achievementId,
      unlockedAt: unlock.record!.unlockedAt
    });
  }

  // The unlock is already on record. A settlement that lost its account mirror
  // retries that write here; if it repairs the mirror, it also completes the
  // announcement that could not happen before.
  function recoverExistingUnlock(candidate: Candidate, unlock: Unlock, unlockKey: string) {
    let stored = null;
    if (unlock.record && typeof accountStore.recordAchievement === 'function') {
      try {
        stored = mirrorAchievementToAccount(candidate, unlock);
      } catch (error) {
        console.error('Achievement account mirror recovery failed:', errorMessage(error));
        return { retryable: true, created: false };
      }
    }
    if (stored?.success && stored.created) {
      announceAchievementBestEffort(candidate, unlock.record, unlockKey);
      return { retryable: false, created: false };
    }
    if (stored?.success === false) return { retryable: true, created: false };
    // A settlement that lost its announcement retries it here instead of
    // dropping it for good.
    if (unlock.record && undeliveredAnnouncements.has(`${candidate.accountId}:${candidate.achievementId}`)) {
      announceAchievementBestEffort(candidate, unlock.record, unlockKey);
    }
    return { retryable: false, created: false };
  }

  // A brand-new unlock must reach the account mirror; if it cannot, the unlock is rolled back.
  function mirrorNewUnlock(candidate: Candidate, unlock: Unlock, unlockKey: string) {
    let stored;
    try {
      stored = mirrorAchievementToAccount(candidate, unlock);
    } catch (error) {
      console.error('Achievement account mirror write failed:', errorMessage(error));
      rollbackAchievementUnlock(candidate, unlock);
      return { retryable: true, created: false };
    }
    if (!stored?.created) {
      if (!stored?.success) {
        rollbackAchievementUnlock(candidate, unlock);
        return { retryable: true, created: false };
      }
      return { retryable: false, created: false };
    }
    announceAchievementBestEffort(candidate, unlock.record, unlockKey);
    return { retryable: false, created: true };
  }

  function recordVerifiedAchievementAttempt(candidate: Candidate, gameId: string | null | undefined, { retry = false } = {}) {
    if (!candidate?.accountId || !candidate.achievementId) return { retryable: false, created: false };
    if (retry) {
      const stop = retryStopOutcome(candidate);
      if (stop) return stop;
    }
    const unlockKey = `${gameId}:${candidate.achievementId}:${candidate.accountId}`;
    const attempt = tryUnlockVerifiedAchievement(candidate, gameId, unlockKey);
    if (!attempt) return { retryable: true, created: false };
    const { unlock } = attempt;
    if (!unlock.created) return recoverExistingUnlock(candidate, unlock, unlockKey);
    return mirrorNewUnlock(candidate, unlock, unlockKey);
  }

  function scheduleVerifiedAchievementRetry(candidate: Candidate, gameId: string | null | undefined, attempt = 1) {
    if (attempt > VERIFIED_ACHIEVEMENT_RETRY_DELAYS_MS.length) {
      console.error('Achievement settlement retry limit reached:', candidate?.achievementId || 'unknown achievement');
      return false;
    }
    const unlockKey = `${gameId}:${candidate.achievementId}:${candidate.accountId}`;
    if (verifiedAchievementRetries.has(unlockKey)) return true;
    if (verifiedAchievementRetries.size >= VERIFIED_ACHIEVEMENT_RETRY_CAP) {
      console.error('Achievement settlement retry queue is full:', candidate.achievementId);
      return false;
    }
    const entry: Retry = { timer: null, candidate, gameId, attempt };
    const delay = VERIFIED_ACHIEVEMENT_RETRY_DELAYS_MS[attempt - 1];
    entry.timer = setTimeoutFn(() => {
      if (verifiedAchievementRetries.get(unlockKey) !== entry) return;
      verifiedAchievementRetries.delete(unlockKey);
      const outcome = recordVerifiedAchievementAttempt(candidate, gameId, { retry: true });
      if (outcome.retryable) scheduleVerifiedAchievementRetry(candidate, gameId, attempt + 1);
      else reconcilePendingPatrolAchievementSettlements(candidate.accountId);
    }, delay);
    entry.timer?.unref?.();
    verifiedAchievementRetries.set(unlockKey, entry);
    return true;
  }

  function runAchievementMirrorRetry(key: string, entry: MirrorRetry) {
    if (verifiedAchievementRetries.get(key) !== entry) return;
    verifiedAchievementRetries.delete(key);
    const { accountId, record, attempt } = entry;
    const account = accountStore.getAccountById?.(accountId);
    if (!account || account.accountDeactivated === true || account.deletionRequestedAt) return;
    try {
      const stored = accountStore.recordAchievement(accountId, { id: record.achievementId, unlockedAt: record.unlockedAt });
      if (!stored?.success) scheduleAchievementMirrorRetry(accountId, record, attempt + 1);
      else reconcilePendingPatrolAchievementSettlements(accountId);
    } catch (error) {
      console.error('Achievement account mirror retry failed:', errorMessage(error));
      scheduleAchievementMirrorRetry(accountId, record, attempt + 1);
    }
  }

  function scheduleAchievementMirrorRetry(accountId: AccountId, record: Award, attempt = 1) {
    if (attempt > VERIFIED_ACHIEVEMENT_RETRY_DELAYS_MS.length) {
      console.error('Achievement mirror retry limit reached:', record?.achievementId || 'unknown achievement');
      return false;
    }
    if (!accountId || !record?.achievementId) return false;
    const key = `mirror:${accountId}:${record.achievementId}`;
    if (verifiedAchievementRetries.has(key)) return true;
    if (verifiedAchievementRetries.size >= VERIFIED_ACHIEVEMENT_RETRY_CAP) {
      console.error('Achievement settlement retry queue is full:', record.achievementId);
      return false;
    }
    const entry: MirrorRetry = { timer: null, accountId, record, attempt };
    entry.timer = setTimeoutFn(() => runAchievementMirrorRetry(key, entry), VERIFIED_ACHIEVEMENT_RETRY_DELAYS_MS[attempt - 1]);
    entry.timer?.unref?.();
    verifiedAchievementRetries.set(key, entry);
    return true;
  }

  function disposeVerifiedAchievementRetries() {
    for (const entry of verifiedAchievementRetries.values()) clearTimeoutFn(entry.timer as ReturnType<typeof setTimeout>);
    verifiedAchievementRetries.clear();
    if (achievementReconciliationInterval) clearIntervalFn(achievementReconciliationInterval);
    achievementReconciliationInterval = null;
  }

  function startAchievementReconciliation(intervalMs = ACHIEVEMENT_RECONCILIATION_INTERVAL_MS) {
    if (achievementReconciliationInterval) return false;
    const delay = Math.max(10_000, Math.min(300_000, Math.floor(Number(intervalMs) || ACHIEVEMENT_RECONCILIATION_INTERVAL_MS)));
    achievementReconciliationInterval = setIntervalFn(() => {
      try {
        reconcileAchievementMirrors();
      } catch (error) {
        console.error('Achievement reconciliation pass failed:', errorMessage(error));
      }
    }, delay);
    achievementReconciliationInterval?.unref?.();
    return true;
  }

  function canRecoverMatchAwards(account: AccountRecord | null): account is AccountRecord {
    return Boolean(account?.id && account.accountDeactivated !== true && !account.deletionRequestedAt);
  }

  function gatherAnnotatedMatches(counts: ReconciliationCounts) {
    const matches: MatchRecord[] = [];
    try {
      const records = matchStore?.listAll?.();
      if (Array.isArray(records)) matches.push(...records.filter(record => record?.matchId));
    } catch (error) {
      console.error('Annotated match recovery lookup failed:', errorMessage(error));
      counts.failed += 1;
    }
    appendAccountMatchHistory(matches, counts);
    // Older matches are applied first so AccountStore's bounded achievement
    // mirror ends with the newest recovered unlocks at the front.
    return matches.sort((a, b) => String(a.completedAt ?? '').localeCompare(String(b.completedAt ?? '')));
  }

  function appendAccountMatchHistory(matches: MatchRecord[], counts: ReconciliationCounts) {
    if (typeof accountStore.listAccounts !== 'function' || typeof accountStore.getMatchHistory !== 'function') return;
    let accounts: AccountRecord[];
    try {
      accounts = accountStore.listAccounts();
    } catch (error) {
      console.error('Account match recovery lookup failed:', errorMessage(error));
      counts.failed += 1;
      return;
    }
    if (!Array.isArray(accounts)) return;
    for (const account of accounts.filter(canRecoverMatchAwards)) {
      try {
        matches.push(...accountStore.getMatchHistory(account.id).filter(record => record?.matchId));
      } catch (error) {
        console.error('Account match recovery lookup failed:', errorMessage(error));
        counts.failed += 1;
      }
    }
  }

  function hasMirroredMatchAward(account: AccountRecord | null, achievementId: string) {
    return account?.achievements?.some(entry => entry?.id === achievementId) === true;
  }

  function hasSourceMatchAward(accountId: AccountId, achievementId: string) {
    return achievementStore.listForAccount(accountId).some(entry => entry?.achievementId === achievementId);
  }

  function repairMatchAward(candidate: Candidate, matchId: MatchRecord['matchId'], counts: ReconciliationCounts) {
    counts.scanned += 1;
    try {
      recordVerifiedAchievement(candidate, matchId);
      const current = accountStore.getAccountById(candidate.accountId);
      const mirrored = hasMirroredMatchAward(current, candidate.achievementId);
      const unlocked = hasSourceMatchAward(candidate.accountId, candidate.achievementId);
      if (mirrored && unlocked) counts.repaired += 1;
      else counts.failed += 1;
    } catch (error) {
      console.error('Match achievement recovery failed:', errorMessage(error));
      counts.failed += 1;
    }
  }

  function reconcileMatchAward(candidate: Candidate, matchId: MatchRecord['matchId'], counts: ReconciliationCounts) {
    const { accountId, achievementId } = candidate;
    const account = accountStore.getAccountById(accountId);
    if (!canRecoverMatchAwards(account)) return;
    const mirrored = hasMirroredMatchAward(account, achievementId);
    let unlocked;
    try {
      unlocked = hasSourceMatchAward(accountId, achievementId);
    } catch (error) {
      console.error('Match achievement lookup failed:', errorMessage(error));
      counts.failed += 1;
      return;
    }
    if (!mirrored || !unlocked) repairMatchAward(candidate, matchId, counts);
  }

  function reconcileAnnotatedMatchAwards() {
    const counts = { scanned: 0, repaired: 0, failed: 0 };
    if (typeof achievementStore.recoveryCandidatesFromAnnotatedMatch !== 'function'
      || typeof accountStore.getAccountById !== 'function' || typeof accountStore.recordAchievement !== 'function') return counts;
    const seen = new Set<string>();
    for (const match of gatherAnnotatedMatches(counts)) {
      const candidates = achievementStore.recoveryCandidatesFromAnnotatedMatch(match);
      for (const candidate of candidates) {
        const key = JSON.stringify([match.matchId, candidate.accountId, candidate.achievementId]);
        if (seen.has(key)) continue;
        seen.add(key);
        reconcileMatchAward(candidate, match.matchId, counts);
      }
    }
    return counts;
  }

  function reconcileAchievementMirrorRecord(accountId: AccountId, record: Award, counts: ReconciliationCounts) {
    if (!record?.achievementId) return;
    counts.scanned += 1;
    try {
      const result = accountStore.recordAchievement(accountId, {
        id: record.achievementId,
        unlockedAt: record.unlockedAt
      });
      if (result?.success && result.created) counts.repaired += 1;
      else if (!result?.success) {
        counts.failed += 1;
        scheduleAchievementMirrorRetry(accountId, record);
      }
    } catch (error) {
      console.error('Achievement mirror reconciliation failed:', errorMessage(error));
      counts.failed += 1;
      scheduleAchievementMirrorRetry(accountId, record);
    }
  }

  function reconcileAchievementAccount(account: AccountRecord | null | undefined, counts: ReconciliationCounts) {
    if (!account?.id || account.accountDeactivated === true || account.deletionRequestedAt) return;
    let records;
    try {
      records = achievementStore.listForAccount(account.id);
    } catch (error) {
      console.error('Achievement mirror reconciliation lookup failed:', errorMessage(error));
      counts.failed += 1;
      return;
    }
    (Array.isArray(records) ? records.slice(-100) : []).forEach(record => {
      reconcileAchievementMirrorRecord(account.id, record, counts);
    });
  }

  function reconcileAchievementMirrors() {
    if (typeof accountStore.listAccounts !== 'function' || typeof achievementStore.listForAccount !== 'function'
      || typeof accountStore.recordAchievement !== 'function') {
      return { scanned: 0, repaired: 0, failed: 0 };
    }
    const accounts = accountStore.listAccounts();
    if (!Array.isArray(accounts)) return { scanned: 0, repaired: 0, failed: 0 };
    const counts = { scanned: 0, repaired: 0, failed: 0 };
    accounts.forEach(account => reconcileAchievementAccount(account, counts));
    const pendingPatrol = reconcilePendingPatrolAchievementSettlements();
    counts.scanned += pendingPatrol.scanned;
    counts.repaired += pendingPatrol.repaired;
    counts.failed += pendingPatrol.failed;
    const matches = reconcileAnnotatedMatchAwards();
    counts.scanned += matches.scanned;
    counts.repaired += matches.repaired;
    counts.failed += matches.failed;
    return counts;
  }

  function patrolSettlementAccounts(accountId: AccountId | null) {
    if (accountId) return [accountStore.getAccountById(accountId)].filter(Boolean);
    if (typeof accountStore.listAccounts !== 'function') return [];
    const accounts = accountStore.listAccounts();
    return Array.isArray(accounts) ? accounts : [];
  }

  function reconcilePendingPatrolAchievementSettlements(accountId: AccountId | null = null) {
    const counts = { scanned: 0, repaired: 0, failed: 0 };
    if (typeof accountStore.getPendingPatrolAchievementSettlements !== 'function') return counts;
    if (typeof accountStore.completePatrolAchievementSettlement !== 'function') return counts;
    if (typeof accountStore.getAccountById !== 'function') return counts;
    if (typeof achievementStore.listForAccount !== 'function') return counts;
    patrolSettlementAccounts(accountId).forEach(account => reconcilePatrolAccount(account, counts));
    return counts;
  }

  function reconcilePatrolAccount(account: AccountRecord | null | undefined, counts: ReconciliationCounts) {
    if (!account?.id || account.accountDeactivated === true || account.deletionRequestedAt) return;
    const settlements = accountStore.getPendingPatrolAchievementSettlements(account.id);
    if (!Array.isArray(settlements)) return;
    settlements.forEach(settlement => reconcilePatrolSettlement(account, settlement, counts));
  }

  function reconcilePatrolSettlement(account: AccountRecord, settlement: PendingPatrolSettlement, counts: ReconciliationCounts) {
    const candidates = patrolAchievementCandidates(account, settlement.score, {
      aceRuns: settlement.aceRuns,
      cleanRun: settlement.cleanRun
    });
    let synced = true;
    // A failed mirror leaves the journal pending but must not skip later candidates.
    candidates.forEach(candidate => {
      counts.scanned += 1;
      if (!syncPatrolCandidate(account, settlement, candidate)) synced = false;
    });
    if (synced) completePatrolJournal(account, settlement, candidates[0], counts);
  }

  function syncPatrolCandidate(account: AccountRecord, settlement: PendingPatrolSettlement, candidate: Candidate) {
    try {
      recordVerifiedAchievement(candidate, `patrol_${settlement.id}`);
      const current = accountStore.getAccountById(account.id);
      const mirrored = current?.achievements?.some(entry => entry?.id === candidate.achievementId) === true;
      const unlocked = achievementStore.listForAccount(account.id).some(entry => entry?.achievementId === candidate.achievementId);
      return mirrored && unlocked;
    } catch (error) {
      console.error('Patrol achievement reconciliation failed:', errorMessage(error));
      return false;
    }
  }

  function completePatrolJournal(account: AccountRecord, settlement: PendingPatrolSettlement, firstCandidate: Candidate | undefined, counts: ReconciliationCounts) {
    try {
      const result = accountStore.completePatrolAchievementSettlement(account.id, settlement.id);
      if (result?.success) {
        counts.repaired += 1;
        return;
      }
      counts.failed += 1;
      if (firstCandidate) scheduleVerifiedAchievementRetry(firstCandidate, `patrol_${settlement.id}`);
    } catch (error) {
      console.error('Patrol achievement journal cleanup failed:', errorMessage(error));
      counts.failed += 1;
      if (firstCandidate) scheduleVerifiedAchievementRetry(firstCandidate, `patrol_${settlement.id}`);
    }
  }

  function recordVerifiedAchievement(candidate: Candidate, gameId: string | null | undefined) {
    if (!candidate?.accountId || !candidate.achievementId) return false;
    const unlockKey = `${gameId}:${candidate.achievementId}:${candidate.accountId}`;
    const outcome = recordVerifiedAchievementAttempt(candidate, gameId);
    if (outcome.retryable) scheduleVerifiedAchievementRetry(candidate, gameId);
    else {
      const pending = verifiedAchievementRetries.get(unlockKey);
      if (pending) clearTimeoutFn(pending.timer as ReturnType<typeof setTimeout>);
      verifiedAchievementRetries.delete(unlockKey);
    }
    return outcome.created;
  }

  // Rolling an unlock back is best-effort: the account store refused the achievement, so the unlock must not stay on record.
  // A failing removal is reported rather than thrown, so it cannot escape the settlement loop and cost the remaining candidates their unlocks.
  function rollbackAchievementUnlock(candidate: Candidate, unlock: Unlock) {
    const achievementId = unlock?.record?.achievementId;
    if (!achievementId) return false;
    try {
      return achievementStore.remove?.(candidate.accountId, achievementId) ?? false;
    } catch (error) {
      console.error('Achievement rollback failed:', errorMessage(error));
      return false;
    }
  }

  // The unlock is already recorded, so the announcement and the notification it
  // stores are best-effort: a failing write must not escape into the
  // settlement loop and cost the remaining candidates their unlocks.
  function announceAchievementBestEffort(candidate: Candidate, record: Award | null, unlockKey: string) {
    let delivered = false;
    try {
      delivered = announceAchievement(candidate, record!, unlockKey);
    } catch (error) {
      console.error('Achievement announcement failed:', errorMessage(error));
    }
    rememberAnnouncementOutcome(`${candidate.accountId}:${candidate.achievementId}`, delivered);
    return delivered;
  }

  // An undelivered announcement is remembered, so the next settlement of the same achievement retries it. A delivered one is forgotten,
  // so nothing is announced twice. A bounded FIFO set, like the mythical announcement keys.
  function rememberAnnouncementOutcome(key: string, delivered: boolean) {
    if (!key) return;
    if (delivered) {
      undeliveredAnnouncements.delete(key);
      return;
    }
    undeliveredAnnouncements.add(key);
    if (undeliveredAnnouncements.size > UNDELIVERED_ANNOUNCEMENT_CAP) {
      const oldest = undeliveredAnnouncements.values().next();
      if (!oldest.done) undeliveredAnnouncements.delete(oldest.value);
    }
  }

  function announceAchievement(candidate: Candidate, record: Award, unlockKey: string) {
    const player = accountStore.getPublicAccountById(record.accountId);
    const payload = {
      kind: 'achievement-unlocked',
      playerId: record.accountId,
      playerDisplayName: player?.displayName || 'A player',
      achievementId: record.achievementId,
      title: candidate.title,
      rarity: candidate.rarity,
      body: candidate.body,
      secret: SECRET_ACHIEVEMENT_IDS.has(record.achievementId),
      titleVisible: true,
      unlockedAt: record.unlockedAt,
      createdAt: record.unlockedAt,
      gameId: record.gameId,
      eventSequence: record.eventSequence || unlockKey,
      evidenceHash: record.evidenceHash
    };
    socketsForAccount(candidate.accountId).forEach(candidateSocket => candidateSocket.emit('achievement-unlocked', payload));
    let delivered = true;
    try {
      notifyAccount(candidate.accountId, payload);
    } catch (error) {
      // A failing notification persist costs the notification only: the
      // server-wide announcement still has to go out.
      delivered = false;
      console.error('Achievement notification failed:', errorMessage(error));
    }
    if (candidate.rarity !== 'MYTHICAL' || candidate.suppressPublicAnnouncement === true) return delivered;
    const displayName = accountStore.getPublicAccountById(candidate.accountId)?.displayName || 'A player';
    broadcastMythicalAchievement({ playerAccountId: candidate.accountId, playerDisplayName: displayName, unlockKey });
    return delivered;
  }

  function broadcastMythicalAchievement({ playerAccountId, playerDisplayName, unlockKey }: { playerAccountId: AccountId; playerDisplayName: string; unlockKey: string }) {
    if (rememberMythicalAnnouncement(unlockKey)) return;
    const displayName = playerDisplayName || 'A player';
    const payload = { kind: 'mythical-achievement', title: 'MYTHICAL ACHIEVEMENT', body: `${displayName} unlocked a MYTHICAL ACHIEVEMENT.`, playerDisplayName: displayName, createdAt: new Date().toISOString() };
    io.emit('mythical-achievement', payload);
    notifyAccount(playerAccountId, { ...payload, body: 'Your Mythical achievement was verified and announced server-wide.' });
  }

  // Returns true when this announcement key was already broadcast (dedupe).
  // Bounded FIFO set: Sets preserve insertion order, so evicting the oldest
  // keeps memory flat without changing duplicate suppression.
  function rememberMythicalAnnouncement(unlockKey: string) {
    if (!unlockKey) return false;
    if (mythicalAnnouncementKeys.has(unlockKey)) return true;
    mythicalAnnouncementKeys.add(unlockKey);
    if (mythicalAnnouncementKeys.size > MYTHICAL_ANNOUNCEMENT_KEYS_CAP) {
      const oldest = mythicalAnnouncementKeys.values().next();
      if (!oldest.done) mythicalAnnouncementKeys.delete(oldest.value);
    }
    return false;
  }

  // patrol runs (Parlor Patrol anti-cheat bookkeeping)

  function patrolRunError(socketId: string, account: Pick<AccountRecord, 'id'> | null, runToken: string) {
    if (!account) return 'That patrol run is no longer available.';
    const run = patrolRuns.get(runToken);
    if (!run) return 'That patrol run is no longer available.';
    if (run.accountId !== account.id) return 'That patrol run is no longer available.';
    if (run.socketId !== socketId && !run.settlementPending) return 'That patrol run is no longer available.';
    if (run.submitted) return 'That patrol run is no longer available.';
    return null;
  }

  function patrolAchievementCandidates(account: Pick<AccountRecord, 'id'>, score: number, result: { cleanRun?: unknown; aceRuns?: unknown }) {
    const candidates: Candidate[] = [];
    if (!PARLOR_PATROL_ENABLED) return candidates;
    if (score >= 10) candidates.push({ accountId: account.id, achievementId: 'patrol-rookie', title: 'PATROL ROOKIE', rarity: 'COMMON', body: 'You scored 10 in Parlor Patrol.' });
    if (score >= 50) candidates.push({ accountId: account.id, achievementId: 'patrol-regular', title: 'PATROL REGULAR', rarity: 'UNCOMMON', body: 'You scored 50 in Parlor Patrol.' });
    if (score > 0 && result.cleanRun === true) candidates.push({ accountId: account.id, achievementId: 'clean-run', title: 'CLEAN RUN', rarity: 'EPIC', body: 'You cleared a wave without missing a target.' });
    if ((result.aceRuns as number) >= 3) candidates.push({ accountId: account.id, achievementId: 'patrol-ace', title: 'PATROL ACE', rarity: 'RARE', body: 'You beat your saved personal best three times.' });
    return candidates;
  }

  function chatRateLimited(socketId: string) {
    const now = Date.now();
    const lastSent = chatLastSent.get(socketId) || 0;
    if (now - lastSent < CHAT_COOLDOWN_MS) return true;
    chatLastSent.set(socketId, now);
    return false;
  }

  const completedRunTtlMs = 5 * 60_000;

  function forgetCompletedRun(token: string, entry: CompletedPatrolRun) {
    if (entry.timer) clearTimeout(entry.timer);
    completedPatrolRuns.delete(token);
  }

  // Successful results are replayable for a bounded time without re-settling.
  function pruneCompletedPatrolRuns() {
    const cutoff = Date.now() - completedRunTtlMs;
    for (const [token, result] of completedPatrolRuns) {
      if (result.completedAt <= cutoff) forgetCompletedRun(token, result);
    }
  }

  function completedPatrolResult(accountId: AccountId, token: string) {
    pruneCompletedPatrolRuns();
    const entry = completedPatrolRuns.get(token);
    return entry?.accountId === accountId ? entry.result : null;
  }

  function makeRoomForCompletedRun() {
    pruneCompletedPatrolRuns();
    while (completedPatrolRuns.size >= 2000) {
      const oldest = completedPatrolRuns.entries().next();
      if (oldest.done) break;
      forgetCompletedRun(...oldest.value);
    }
  }

  function rememberCompletedPatrolResult(accountId: AccountId, token: string, result: Data) {
    makeRoomForCompletedRun();
    const entry: CompletedPatrolRun = { accountId, result, completedAt: Date.now(), timer: null };
    entry.timer = setTimeout(() => {
      if (completedPatrolRuns.get(token) === entry) completedPatrolRuns.delete(token);
    }, completedRunTtlMs);
    entry.timer.unref?.();
    completedPatrolRuns.set(token, entry);
  }

  function prunePatrolRuns() {
    const now = Date.now();
    for (const [token, run] of patrolRuns) {
      if (run && !patrolRunRetentionExpired(run, now)) continue;
      if (run?.timer) clearTimeout(run.timer);
      patrolRuns.delete(token);
    }
  }

  function chatBlockedInRoom(room: { game: { players: Player[] } }, player: Player | null | undefined) {
    if (!player?.accountId) return false;
    return room.game.players.some(other => blockedRoomMember(player, other));
  }

  function blockedRoomMember(player: Player, other: Player) {
    if (!other.accountId) return false;
    if (other.id === player.id) return false;
    return socialStore.areBlocked(player.accountId, other.accountId);
  }

  return {
    accountForSocket,
    allowAnonymousAction,
    allowSocialAction,
    chatBlockedInRoom,
    chatLastSent,
    chatRateLimited,
    completedPatrolResult,
    completedPatrolRuns,
    dispose: disposeVerifiedAchievementRetries,
    emitSocialUpdate,
    notifyAccount,
    patrolAchievementCandidates,
    patrolRunError,
    prunePatrolRuns,
    patrolRuns,
    publicPlayerCard,
    recentPlayers,
    recordVerifiedAchievement,
    reconcileAchievementMirrors,
    reconcilePendingPatrolAchievementSettlements,
    startAchievementReconciliation,
    rememberCompletedPatrolResult,
    socialRateBucketCount: () => socialRateBuckets.size,
    socketsForAccount,
    socialSummary
  };
}

export { createSocialApi };
