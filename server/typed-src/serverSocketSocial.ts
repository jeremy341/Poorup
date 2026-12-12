// The social socket domain: chat, friends and blocks, invites, notifications, player cards, search, match history and leaderboards. Parlor Patrol lives in serverSocketPatrol.js.
// Ack payloads, error strings and emit order are a wire contract with the client. The branchy handlers (friend-request privacy,
// player-card visibility, search, history, invites) are written as guard chains in the propertyApi.js style.
import { listMatchRecordsForAccount } from './matchHistoryAdapter.js';
import { PARLOR_PATROL_ENABLED } from './accountStore.js';
import { reply } from '../socketHandlerSupport.js';
import { authAttemptKey } from './serverSocketAccount.js';
import { normalizeChatText, matchHistoryPrivacyError, summarizeMatchHistoryRecordForViewer } from '../roomSetup.js';
import { registerPatrolSocketHandlers } from '../serverSocketPatrol.js';
import { BOT_PERSONAS } from '../botPersonas.js';
import { botPersonaStore } from '../botPersonaStore.js';

import type { AccountStore } from './accountStore.js';
import type { AccountRecord, LeaderboardOptions, LeaderboardRow, MatchRecord } from './accountTypes.js';
import type { MatchStore } from './matchStore.js';
import type { SocialStore } from './socialStore.js';
import type { Listener } from './socketEventListener.js';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';

type Payload = Record<string, unknown>;
type Callback = unknown;
type Socket = Parameters<typeof authAttemptKey>[0] & {
  handshake?: { address?: string; headers?: IncomingHttpHeaders };
  request?: IncomingMessage;
  on?(event: string, handler: () => void): unknown;
  emit(event: string, value: unknown): unknown;
};
type Account = Pick<AccountRecord, 'id' | 'displayName' | 'username' | 'color' | 'avatarGrid' | 'privacy'> & { accountDeactivated?: unknown };
type Viewer = Account | null;
type PublicAccount = NonNullable<ReturnType<AccountStore['getPublicAccountById']>>;
type Target = Account | PublicAccount;
type FriendRelationship = ReturnType<SocialStore['friendshipBetween']>;
type Friendship = NonNullable<FriendRelationship>;
type FriendMutation = { friendship: Friendship; other?: { accountId: string; displayName: string } | null };
type RoomPlayer = { id: string; nickname?: string; accountId?: string | null };
type Room = {
  publicId?: string;
  roomCode: string;
  roomName: string;
  visibility: 'public' | 'private';
  game: { getPlayerById(playerId: string): RoomPlayer | null | undefined };
  getPlayerBySocket(socketId: string): RoomPlayer | null | undefined;
};
type SocialSummary = { friends?: unknown; requests?: unknown; outgoing?: unknown };
type PlayerCard = Payload & { username?: string; id?: string; historyFriendsOnly?: boolean; historyPrivate?: boolean };
type CardProjection = { card?: PlayerCard | null; canSeePrivateMatches?: boolean; canSeeRecent?: boolean; getRecentMatches?: () => unknown };
type CardContext = { card: PlayerCard | null; target: Target; canSeePrivateMatches: boolean; canSeeRecent: boolean };
type BoardScope = 'all' | 'month' | 'friends';
type BoardOptions = Omit<LeaderboardOptions, 'primaryMetric'> & { primaryMetric?: unknown };
type Board = { success: boolean; metric: string; scope: BoardScope; rows: LeaderboardRow[] };
type Snapshot = { success: boolean; scope: BoardScope; generatedAt: string; metrics: Record<string, LeaderboardRow[]> };
type CachedBoard = Board | Snapshot;
type BoardReader<T extends CachedBoard> = (() => T) & { serve(board: T): unknown };
type StoredInvite = ReturnType<SocialStore['getInvite']>;
type SocialAccountStore = Pick<AccountStore, 'accounts' | 'getPublicAccountById' | 'findAccountByUsername' | 'getAccountSnapshot' | 'getPublicMatchSummaries' | 'getMatchHistory' | 'clearRecentPlayersForAccount' | 'getLeaderboard'> & {
  // IDs arrive from JSON and the map also accepts public usernames as a
  // fallback. Non-string references remain misses as before.
  getAccountById(reference: unknown): AccountRecord | null;
  getLeaderboardSnapshot(metrics?: readonly string[], options?: Omit<LeaderboardOptions, 'primaryMetric'> & { primaryMetric?: string | null }): ReturnType<AccountStore['getLeaderboardSnapshot']>;
};
type SocialRuntime = {
  accountStore: SocialAccountStore;
  socialStore: SocialStore;
  matchStore: Pick<MatchStore, 'listAll' | 'listForAccount'>;
  getRoomForSocket(socket: Socket, callback: Callback): Room | null | undefined;
  roomManager: { getRoomBySocket(socketId: string): Room | null | undefined };
  acceptRoomInvite(socket: Socket, account: Account, invite: StoredInvite, payload: Payload): unknown;
  io: { in(room: string): { emit(event: string, value: unknown): unknown } };
  now?: () => number;
  social: {
    accountForSocket(socket: Socket, payload: Payload): AccountRecord | null;
    allowAnonymousAction(peer: string, action: string): boolean;
    allowSocialAction(accountId: string, action: string): boolean;
    chatBlockedInRoom(room: Room, player: RoomPlayer | null | undefined): boolean;
    chatRateLimited(socketId: string): boolean;
    emitSocialUpdate(accountId: string): unknown;
    notifyAccount(accountId: string, notification: Payload): unknown;
    publicPlayerCard(accountId: string, viewerId: string | null): PlayerCard | null;
    recentPlayers(accountId: string): unknown[];
    socialSummary(accountId: string): SocialSummary;
  };
};

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const LEADERBOARD_METRICS = Object.freeze([
  'wins', 'games', 'rate', 'achievements', 'mythical', 'bankruptcies',
  'events', 'auctions', 'rent', 'casino', 'market', 'playerloans',
  'equity', 'loans',
  ...(PARLOR_PATROL_ENABLED ? ['patrol'] : []),
]);

// Rankings walk every account's match history, so a computed board is reused for
// a short while and only a bounded number of recomputes is allowed per client.
const LEADERBOARD_CACHE_TTL_MS = 30_000;
const LEADERBOARD_CACHE_MAX = 128;
const TOO_MANY_REQUESTS = { success: false, error: 'Too many requests. Try again in a minute.' };
const LEADERBOARD_BUSY ={ success: false, error: 'Rankings are busy. Try again shortly.' };
const leaderboardCaches = new WeakMap<SocialAccountStore, Map<string, { at: number; ack: CachedBoard }>>();

const PLAYER_NOT_FOUND ={ success: false, error: 'Player not found.' };
const ACCOUNT_DELETION_PENDING = { success: false, code: 'ACCOUNT_DELETION_PENDING', error: 'Account deletion is pending.' };

// Public social references use the already-public username, not the internal account UUID. Keep the existing wire field names
// while accountStore IDs stay server-side.
export function publicSearchProfile(account: Account) {
  return { id: account.username, username: account.username, displayName: account.displayName, color: account.color, avatarGrid: account.avatarGrid };
}

export function publicLeaderboardRow<T>(row: T) {
  if (!row || typeof row !== 'object') return row;
  const fields = ['displayName', 'username', 'color', 'avatarGrid', 'value', 'games', 'wins', 'achievements', 'achievementScore', 'mythical', 'bankLoanRepayments', 'bankLoanDefaults', 'trend'];
  const data = row as Payload;
  return { ...Object.fromEntries(fields.filter(field => Object.hasOwn(data, field)).map(field => [field, data[field]])), accountId: data.username };
}

export function projectPlayerCardAccess({ card, canSeeRecent, getRecentMatches = () => [] }: CardProjection = {}) {
  if (!card) return card;
  return {
    ...card,
    id: card.username || card.id,
    historyPrivate: !canSeeRecent || card.historyPrivate,
    historyFriendsOnly: !canSeeRecent && card.historyFriendsOnly,
    recentMatches: canSeeRecent ? getRecentMatches() : []
  };
}

function registerSocialSocketHandlers(listen: Listener, socket: Socket, runtime: SocialRuntime) {
  // Keep the shared Socket.IO listener contract; every field stays unknown
  // until its existing parser, policy or store boundary reads it.
  const on = (event: string, handler: (payload: Payload | undefined, callback: Callback) => unknown) =>
    listen(event, (payload, callback) => handler(payload as Payload | undefined, callback));
  const { accountStore, socialStore, matchStore } = runtime;
  const { accountForSocket, allowAnonymousAction, allowSocialAction, chatBlockedInRoom, chatRateLimited, emitSocialUpdate, notifyAccount, publicPlayerCard, recentPlayers, socialSummary } = runtime.social;

  function restricted(account: Viewer) {
    return account?.accountDeactivated === true;
  }

  function socialMutationAccount(payload: Payload, signInError: string, callback: Callback) {
    const account = accountForSocket(socket, payload);
    if (!account) {
      reply(callback, { success: false, error: signInError });
      return null;
    }
    if (restricted(account)) {
      reply(callback, ACCOUNT_DELETION_PENDING);
      return null;
    }
    return account;
  }

  // The public account view does not say whether the account asked for deletion.
  function accountDeactivated(accountId: string) {
    return accountStore.getAccountById(accountId)?.accountDeactivated === true;
  }

  on('send-chat', (payload = {}, callback) => {
    const text = normalizeChatText(payload.text);
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    const player = room.getPlayerBySocket(socket.id);
    if (!text) {
      return reply(callback, { success: false, error: 'Message cannot be empty.' });
    }
    if (chatBlockedInRoom(room, player)) {
      return reply(callback, { success: false, error: 'You cannot message a blocked player in this room.' });
    }
    if (chatRateLimited(socket.id)) {
      return reply(callback, { success: false, error: 'Please wait before sending another message.' });
    }
    broadcastChatMessage(room, text, player);
    reply(callback, { success: true });
  });

  function broadcastChatMessage(room: Room, text: string, player: RoomPlayer | null | undefined) {
    const nickname = player?.nickname || 'Guest';
    const senderId = player?.id || null;
    runtime.io.in(room.roomCode).emit('chat-message', { text, nickname, senderId });
  }

  on('get-social-data', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to use social features.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    reply(callback, { success: true, social: socialSummary(account.id) });
  });

  on('get-self-profile', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to view your profile.' });
    reply(callback, { success: true, account: accountStore.getAccountSnapshot(account.id) });
  });

  on('get-friends', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to view friends.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const summary = socialSummary(account.id);
    reply(callback, { success: true, friends: summary.friends, requests: summary.requests, outgoing: summary.outgoing });
  });

  on('get-friend-requests', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to view friend requests.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const summary = socialSummary(account.id);
    reply(callback, { success: true, requests: summary.requests, outgoing: summary.outgoing });
  });

  on('get-notifications', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to view notifications.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    reply(callback, { success: true, notifications: socialStore.listFor(account.id).notifications });
  });

  on('send-friend-request', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Create an account before sending friend requests.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    if (!allowSocialAction(account.id, 'friend-request')) return reply(callback, { success: false, error: 'Too many requests. Try again in a minute.' });
    const target = lookupTarget(payload.targetAccountId, payload.username);
    if (!target || accountDeactivated(target.id)) return reply(callback, PLAYER_NOT_FOUND);
    const rejected = friendRequestRejection(account, target);
    if (rejected) return reply(callback, { success: false, error: rejected });
    sendFriendRequest(account, target, callback);
  });

  on('respond-friend-request', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to manage friend requests.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const result = socialStore.respondFriend(account.id, payload.friendshipId, payload.accept === true);
    if (result.success) respondFriendRequestSideEffects(account, result as FriendMutation);
    reply(callback, result);
  });

  on('remove-friend', socialMutationHandler((id, p) => socialStore.removeFriend(id, p.otherAccountId), 'Sign in to manage friends.', true, 'remove-friend'));

  on('block-player', socialMutationHandler((id, p) => socialStore.blockPlayer(id, p.otherAccountId), 'Sign in to manage blocks.', true, 'block-player'));

  on('cancel-friend-request', socialMutationHandler((id, p) => socialStore.cancelFriendRequest(id, p.friendshipId), 'Sign in to manage friend requests.', false, 'cancel-friend-request'));

  function notificationAlreadyRead(accountId: string, notificationId: string) {
    if (!notificationId) return false;
    const notification = (socialStore.listFor?.(accountId)?.notifications || []).find(entry => entry?.id === notificationId);
    return Boolean(notification?.readAt);
  }

  function markNotificationRead(accountId: string, notificationId: string, callback: Callback) {
    if (!allowSocialAction(accountId, 'notification-read')) return reply(callback, TOO_MANY_REQUESTS);
    const result = socialStore.markNotificationRead(accountId, notificationId);
    if (!result.success) return reply(callback, result);
    emitSocialUpdate(accountId);
    reply(callback, result);
  }

  on('mark-notification-read', (payload = {}, callback) => {
    const account = socialMutationAccount(payload, 'Sign in to manage notifications.', callback);
    if (!account) return;
    const notificationId = String(payload.notificationId || '').trim();
    // An already-read notification is not rewritten: the store write is skipped.
    if (notificationAlreadyRead(account.id, notificationId)) return reply(callback, { success: true });
    return markNotificationRead(account.id, notificationId, callback);
  });

  // Shared skeleton of the "store mutation then refresh the social summary"
  // handlers (remove/block/cancel): sign-in guard, verb, refresh, ack.
  function normalizedSocialMutation(payload: Payload, callback: Callback) {
    const otherId = payload.otherAccountId ? resolveAccountId(payload.otherAccountId) : null;
    if (payload.otherAccountId && !otherId) {
      reply(callback, PLAYER_NOT_FOUND);
      return null;
    }
    return { payload: otherId ? { ...payload, otherAccountId: otherId } : payload, otherId };
  }

  function socialMutationHandler(verb: (accountId: string, payload: Payload) => { success: boolean }, signInError: string, alsoOther: boolean, budgetAction: string | null = null) {
    return function socialMutation(payload: Payload = {}, callback: Callback) {
      const account = socialMutationAccount(payload, signInError, callback);
      if (!account) return;
      if (budgetAction && !allowSocialAction(account.id, budgetAction)) return reply(callback, TOO_MANY_REQUESTS);
      const mutation = normalizedSocialMutation(payload, callback);
      if (!mutation) return;
      const result = verb(account.id, mutation.payload);
      if (!result.success) return reply(callback, result);
      emitSocialUpdate(account.id);
      if (alsoOther && mutation.otherId) emitSocialUpdate(mutation.otherId);
      reply(callback, result);
    };
  }

  on('report-player', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to report a player.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    if (!allowSocialAction(account.id, 'report-player')) return reply(callback, TOO_MANY_REQUESTS);
    const otherId = resolveAccountId(payload.otherAccountId);
    if (!otherId) return reply(callback, PLAYER_NOT_FOUND);
    const result = socialStore.reportPlayer(account.id, otherId, payload.reason);
    reply(callback, result);
  });

  // A computer player's public page: its own record and its most recent matches. Computer players have no privacy settings to honour.
  on('get-computer-profile', (payload = {}, callback) => {
    // Each call scans every stored match, and the caller may be anonymous, so the budget is per peer.
    if (!allowAnonymousAction(authAttemptKey(socket), 'computer-profile')) return reply(callback, TOO_MANY_REQUESTS);
    const persona = BOT_PERSONAS.find(entry => entry.id === payload.personaId);
    if (!persona) return reply(callback, { success: false, error: 'Computer player not found.' });
    const stats = botPersonaStore.profileFor(persona.id);
    const matches = matchStore.listAll()
      .filter(record => (record.participants || []).some(entry => entry.personaId === persona.id))
      .slice(0, 10)
      .map(record => {
        const row = record.participants!.find(entry => entry.personaId === persona.id);
        return { completedAt: record.completedAt || null, placement: row?.finalPlacement ?? null, players: record.participants!.length, events: ((record.globalEvents || []) as unknown[]).length };
      });
    reply(callback, { success: true, profile: { id: persona.id, name: persona.name, difficulty: persona.difficulty, ...stats }, matches });
  });

  on('get-public-player-card', (payload = {}, callback) => {
    const viewer = accountForSocket(socket, payload);
    if (restricted(viewer)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const rateError = playerCardRateError(viewer);
    if (rateError) {
      return reply(callback, { success: false, error: rateError });
    }
    const target = roomPlayerTarget(payload);
    if (!target) return reply(callback, PLAYER_NOT_FOUND);
    if (blockedCardView(viewer, target)) return reply(callback, { success: false, error: 'This player is unavailable.' });
    const relationship = viewer ? socialStore.friendshipBetween(viewer.id, target.id) : null;
    reply(callback, publicPlayerCardAck(viewer, target, relationship));
  });

  on('search-players', (payload = {}, callback) => {
    const viewer = accountForSocket(socket, payload);
    if (!searchRateAllowed(viewer)) return reply(callback, { success: false, error: 'Too many searches. Try again in a minute.' });
    const query = normalizeSearchQuery(payload.query);
    if (query.length < 3) return reply(callback, { success: true, players: [] });
    const exact = payload.exact === true;
    const players = [...searchMatches(query, exact, viewer), ...(exact ? [] : computerMatches(query))].slice(0, 20);
    reply(callback, { success: true, players });
  });

  on('get-match-history', (payload = {}, callback) => {
    const viewer = accountForSocket(socket, payload);
    // A history read walks the target's stored records, so it has a per-viewer budget like the other read-heavy social lookups.
    const historyAllowed = viewer ? allowSocialAction(viewer.id, 'match-history') : allowAnonymousAction(authAttemptKey(socket), 'match-history');
    if (!historyAllowed) return reply(callback, TOO_MANY_REQUESTS);
    if (restricted(viewer)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const target = lookupAccountTarget(payload.accountId, viewer);
    if (!target || (target.accountDeactivated === true && target.id !== viewer?.id)) return reply(callback, PLAYER_NOT_FOUND);
    // A block hides the blocker everywhere else (card, search): the history follows the same gate.
    if (blockedCardView(viewer, target)) return reply(callback, PLAYER_NOT_FOUND);
    const friendship = viewer ? socialStore.friendshipBetween(viewer.id, target.id) : null;
    const { canSeePrivateHistory, error: privacyError } = matchHistoryPrivacyError(viewer, target, friendship);
    if (privacyError) return reply(callback, { success: false, error: privacyError });
    const records = effectiveMatchRecords(target.id, canSeePrivateHistory);
    reply(callback, { success: true, history: projectMatchHistory(records, viewer, target) });
  });

  on('get-recent-players', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to view recent players.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    reply(callback, { success: true, players: recentPlayers(account.id).slice(0, 20) });
  });

  on('clear-recent-players', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to clear recent players.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const result = accountStore.clearRecentPlayersForAccount(account.id);
    if (result.success) emitSocialUpdate(account.id);
    reply(callback, result);
  });

  on('get-leaderboard', (payload = {}, callback) => {
    const metric = LEADERBOARD_METRICS.find(metric => metric === payload.metric) ?? 'wins';
    leaderboardGuardedQuery(payload, callback, (scope, options, viewer) => leaderboardAck(callback, metric, scope, options, viewer));
  });

  on('get-leaderboard-snapshot', (payload = {}, callback) => {
    leaderboardGuardedQuery(payload, callback, (scope, options, viewer) => snapshotAck(callback, scope, options, viewer));
  });

  on('send-room-invite', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to send room invites.' });
    if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const room = runtime.getRoomForSocket(socket, callback);
    if (!room) return;
    const seated = room.getPlayerBySocket(socket.id);
    if (!seated || seated.accountId !== account.id) {
      return reply(callback, { success: false, error: 'Only the signed-in seat can send room invites.' });
    }
    if (!allowSocialAction(account.id, 'room-invite')) return reply(callback, { success: false, error: 'Too many invites. Try again in a minute.' });
    const targetId = resolveAccountId(payload.targetAccountId);
    const target = targetId ? accountStore.getPublicAccountById(targetId) : null;
    if (!target || accountDeactivated(target.id)) return reply(callback, PLAYER_NOT_FOUND);
    const rejected = roomInviteRejection(account, target);
    if (rejected) return reply(callback, rejected);
    sendRoomInvite(account, target, room, callback);
  });

  on('respond-room-invite', (payload = {}, callback) => {
    const account = accountForSocket(socket, payload);
    if (!account) return reply(callback, { success: false, error: 'Sign in to manage room invites.' });
    const invite = socialStore.getInvite(account.id, payload.inviteId);
    if (payload.accept === true) {
      // A pending deletion never takes a seat (declining stays allowed).
      if (restricted(account)) return reply(callback, ACCOUNT_DELETION_PENDING);
      return reply(callback, runtime.acceptRoomInvite(socket, account, invite, payload));
    }
    const result = socialStore.respondInvite(account.id, payload.inviteId, payload.accept === true);
    if (result.success) emitSocialUpdate(account.id);
    reply(callback, result);
  });

  registerPatrolSocketHandlers(on, socket, runtime, { restricted, accountDeletionPending: ACCOUNT_DELETION_PENDING });

  function lookupTarget(accountId: unknown, username: unknown): Target | null {
    if (accountId) {
      const account = accountStore.getAccountById(accountId) || accountStore.findAccountByUsername(accountId);
      return account ? accountStore.getPublicAccountById(account.id) : null;
    }
    return accountStore.findAccountByUsername(username);
  }

  function lookupAccountTarget(accountId: unknown, viewer: AccountRecord | null) {
    if (accountId) return accountStore.getAccountById(accountId) || accountStore.findAccountByUsername(accountId);
    return viewer;
  }

  function resolveAccountId(reference: unknown) {
    const account = accountStore.getAccountById(reference) || accountStore.findAccountByUsername(reference);
    return account?.id || null;
  }

  function friendRequestRejection(account: Account, target: Target) {
    const targetAccount = accountStore.getAccountById(target.id);
    const mode = targetAccount?.privacy?.friendRequests;
    if (mode === 'nobody') return 'This player is not accepting friend requests.';
    if (mode !== 'friends') return null;
    if (hasMutualFriend(account.id, target.id)) return null;
    const relationship = socialStore.friendshipBetween(account.id, target.id);
    if (relationship?.status === 'accepted') return null;
    return 'This player accepts requests from friends of friends.';
  }

  function hasMutualFriend(accountId: string, targetId: string) {
    const viewerGraph = socialStore.listFor(accountId);
    const targetGraph = socialStore.listFor(targetId);
    return viewerGraph.friends.some(friendId => targetGraph.friends.includes(friendId));
  }

  function sendFriendRequest(account: Account, target: Target, callback: Callback) {
    const result = socialStore.requestFriend(account.id, target.id);
    if (result.success) announceFriendRequest(account, target, result as FriendMutation);
    reply(callback, result);
  }

  function announceFriendRequest(account: Account, target: Target, result: FriendMutation) {
    notifyAccount(target.id, { kind: 'friend-request', title: 'FRIEND REQUEST', body: `${account.displayName} sent you a friend request.`, metadata: { friendshipId: result.friendship.id, accountId: account.id } });
    emitSocialUpdate(account.id);
    emitSocialUpdate(target.id);
  }

  function respondFriendRequestSideEffects(account: Account, result: FriendMutation) {
    const otherId = result.friendship.requesterId;
    const other = accountStore.getPublicAccountById(otherId);
    notifyAccount(otherId, friendResponseNotification(account, result.friendship));
    emitSocialUpdate(account.id);
    emitSocialUpdate(otherId);
    result.other = other ? { accountId: other.id, displayName: other.displayName } : null;
  }

  function friendResponseNotification(account: Account, friendship: Friendship) {
    const accepted = friendship.status === 'accepted';
    return {
      kind: 'friend-response',
      title: accepted ? 'FRIEND REQUEST ACCEPTED' : 'FRIEND REQUEST DECLINED',
      body: `${account.displayName} ${accepted ? 'accepted' : 'declined'} your friend request.`,
      metadata: { accountId: account.id }
    };
  }

  function blockedCardView(viewer: Viewer, target: Target) {
    if (!viewer) return false;
    if (viewer.id === target.id) return false;
    return socialStore.areBlocked(viewer.id, target.id);
  }

  function playerCardRateError(viewer: Viewer) {
    // A signed-in card read costs the account bucket as well: the card walks
    // the target's account and match history.
    const allowed = viewer
      ? allowSocialAction(viewer.id, 'player-card')
      : allowAnonymousAction(authAttemptKey(socket), 'player-card');
    return allowed ? null : 'Too many player card requests. Try again in a minute.';
  }

  function roomPlayerTarget(payload: Payload) {
    const roomPlayer = payload.roomPlayerId
      ? runtime.roomManager.getRoomBySocket(socket.id)?.game.getPlayerById(String(payload.roomPlayerId))
      : null;
    if (roomPlayer?.accountId) return accountStore.getPublicAccountById(roomPlayer.accountId);
    return lookupTarget(payload.accountId, payload.username);
  }

  function searchRateAllowed(viewer: Viewer) {
    return viewer ? allowSocialAction(viewer.id, 'player-search') : allowAnonymousAction(authAttemptKey(socket), 'player-search');
  }

  function publicPlayerCardAck(viewer: Viewer, target: Target, relationship: FriendRelationship) {
    const canSeePrivateMatches = canSeePrivateHistory(viewer, target, relationship);
    const card = publicPlayerCard(target.id, viewer?.id || null);
    // The card follows the same gates as get-match-history: a private history is
    // the owner's alone, and a deactivated account (masked) shows no matches.
    const masked = card?.accountDeactivated === true && viewer?.id !== target.id;
    const canSeeRecent = !masked && !matchHistoryPrivacyError(viewer, target, relationship).error;
    return {
      success: true,
      player: projectCardAccess({ card, target, canSeePrivateMatches, canSeeRecent }),
      relationship: relationship ? relationship.status : 'none'
    };
  }

  function canSeePrivateHistory(viewer: Viewer, target: Target, relationship: FriendRelationship) {
    if (viewer?.id === target.id) return true;
    return relationship?.status === 'accepted';
  }

  function projectCardAccess(context: CardContext) {
    return projectPlayerCardAccess({
      card: context.card,
      canSeePrivateMatches: context.canSeePrivateMatches,
      canSeeRecent: context.canSeeRecent,
      getRecentMatches: () => accountStore.getPublicMatchSummaries(context.target.id, context.canSeePrivateMatches, 5)
    });
  }

  function normalizeSearchQuery(value: unknown) {
    return String(value || '').trim().toLowerCase().slice(0, 32);
  }

  function searchMatches(query: string, exact: boolean, viewer: Viewer) {
    return [...accountStore.accounts.values()]
      .filter(candidate => searchNameMatches(candidate, query, exact))
      .filter(candidate => searchableByViewer(candidate, viewer))
      .slice(0, 20)
      .map(publicSearchProfile);
  }

  // Computer players are findable by name in player search, but never in the exact-match rankings lookup.
  function computerMatches(query: string) {
    return BOT_PERSONAS
      .filter(persona => persona.name.toLowerCase().includes(query))
      .map(persona => ({ id: `computer:${persona.id}`, personaId: persona.id, computer: true, displayName: persona.name, username: null, difficulty: persona.difficulty, mutualFriends: null }));
  }

  function searchNameMatches(candidate: Account, query: string, exact: boolean) {
    if (exact) return candidate.username === query;
    return candidate.username.includes(query);
  }

  function searchableByViewer(candidate: Account, viewer: Viewer) {
    if (candidate.accountDeactivated === true && candidate.id !== viewer?.id) return false;
    if (!viewer) return true;
    if (candidate.id === viewer.id) return true;
    return !socialStore.areBlocked(viewer.id, candidate.id);
  }

  function effectiveMatchRecords(targetId: string, canSeePrivateHistory: boolean) {
    return listMatchRecordsForAccount({ accountId: targetId, accountStore, matchStore })
      .filter(record => visibleHistoryRecord(record, canSeePrivateHistory));
  }

  function visibleHistoryRecord(record: MatchRecord, canSeePrivateHistory: boolean) {
    if (canSeePrivateHistory) return true;
    return record.roomVisibility !== 'private';
  }

  function projectMatchHistory(records: MatchRecord[], viewer: Viewer, target: Target) {
    if (viewer?.id === target.id) return records;
    return records.map(record => summarizeMatchHistoryRecordForViewer(record, viewer?.id, target.id));
  }

  function leaderboardScope(rawScope: unknown): BoardScope {
    if (rawScope === 'month' || rawScope === 'friends') return rawScope;
    return 'all';
  }

  function leaderboardWindow(scope: BoardScope) {
    if (scope !== 'month') return { since: null };
    return { since: Date.now() - MONTH_MS };
  }

  function friendScopeAccountIds(viewer: Viewer) {
    if (!viewer) return null;
    const graph = socialStore.listFor(viewer.id);
    return [viewer.id, ...graph.friends];
  }

  function leaderboardGuardedQuery(payload: Payload, callback: Callback, buildAck: (scope: BoardScope, options: BoardOptions, viewer: Viewer) => unknown) {
    const viewer = accountForSocket(socket, payload);
    if (restricted(viewer)) return reply(callback, ACCOUNT_DELETION_PENDING);
    const scope = leaderboardScope(payload.scope);
    const options: BoardOptions = { ...leaderboardWindow(scope), primaryMetric: payload.metric };
    if (scope !== 'friends') return buildAck(scope, options, viewer);
    const accountIds = friendScopeAccountIds(viewer);
    if (!accountIds) return reply(callback, { success: false, error: 'Sign in to view friend rankings.' });
    options.accountIds = accountIds;
    buildAck(scope, options, viewer);
  }

  function leaderboardCache() {
    const existing = leaderboardCaches.get(accountStore);
    if (existing) return existing;
    const cache = new Map<string, { at: number; ack: CachedBoard }>();
    leaderboardCaches.set(accountStore, cache);
    return cache;
  }

  // Global and month boards are the same for every viewer, so one computed board
  // serves everyone for a while. A recompute spends the caller's budget; when it
  // is spent the last board is served, or the request is refused if there is none.
  function cachedLeaderboard<T extends CachedBoard>(key: string, viewer: Viewer, compute: BoardReader<T>) {
    const cache = leaderboardCache();
    const at = typeof runtime.now === 'function' ? runtime.now() : Date.now();
    // Board and snapshot readers generate disjoint keys (board| and snapshot|).
    const hit = cache.get(key) as { at: number; ack: T } | undefined;
    if (hit && at - hit.at < LEADERBOARD_CACHE_TTL_MS) return compute.serve(hit.ack);
    const allowed = viewer ? allowSocialAction(viewer.id, 'leaderboard') : allowAnonymousAction(authAttemptKey(socket), 'leaderboard');
    if (!allowed) return hit ? compute.serve(hit.ack) : LEADERBOARD_BUSY;
    const ack = compute();
    cache.delete(key);
    cache.set(key, { at, ack });
    while (cache.size > LEADERBOARD_CACHE_MAX) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      cache.delete(oldest.value);
    }
    return compute.serve(ack);
  }

  function mayReadAchievementStats(owner: AccountRecord, viewer: Viewer, graph: Pick<SocialStore, 'friendshipBetween'>) {
    const level = owner?.privacy?.achievements;
    if (level !== 'private' && level !== 'friends') return true;
    if (!viewer) return false;
    if (viewer.id === owner.id) return true;
    if (level !== 'friends') return false;
    return graph.friendshipBetween(viewer.id, owner.id)?.status === 'accepted';
  }

  function publicLeaderboardRowForViewer(row: LeaderboardRow, owner: AccountRecord, metric: string, viewer: Viewer, graph: Pick<SocialStore, 'friendshipBetween'>) {
    if (mayReadAchievementStats(owner, viewer, graph)) return row;
    if (metric === 'achievements' || metric === 'mythical') return null;
    const publicRow = { ...row };
    delete publicRow.achievements;
    delete publicRow.achievementScore;
    delete publicRow.mythical;
    return publicRow;
  }

  // An account that keeps its achievements private (or friends-only) is not
  // ranked by them, and its achievement figures are not published on any other
  // board, unless the viewer is the owner or (friends-only) an accepted friend.
  function withAchievementPrivacy(metric: string, rows: LeaderboardRow[], viewer: Viewer = null) {
    const graph: Pick<SocialStore, 'friendshipBetween'> = viewer && typeof socialStore.friendshipIndex === 'function' ? socialStore.friendshipIndex() : socialStore;
    return rows.flatMap(row => {
      const owner = accountStore.getAccountById(row?.accountId);
      if (!owner || accountDeactivated(row.accountId)) return [];
      const visibleRow = publicLeaderboardRowForViewer(row, owner, metric, viewer, graph);
      return visibleRow ? [visibleRow] : [];
    });
  }

  function leaderboardAck(callback: Callback, metric: string, scope: BoardScope, options: BoardOptions, viewer: Viewer) {
    const compute = () => ({ success: true, metric, scope, rows: accountStore.getLeaderboard(metric, options as LeaderboardOptions) });
    compute.serve = (ack: Board) => ({ ...ack, rows: withAchievementPrivacy(metric, ack.rows || [], viewer).map(publicLeaderboardRow) });
    if (scope === 'friends') {
      // A friends board is per viewer and never cached, so every recompute
      // costs the caller's budget.
      if (!viewer) return reply(callback, LEADERBOARD_BUSY);
      if (!allowSocialAction(viewer.id, 'leaderboard')) return reply(callback, LEADERBOARD_BUSY);
      return reply(callback, compute.serve(compute()));
    }
    reply(callback, cachedLeaderboard(`board|${scope}|${metric}`, viewer, compute));
  }

  function snapshotAck(callback: Callback, scope: BoardScope, options: BoardOptions, viewer: Viewer) {
    const primaryMetric = LEADERBOARD_METRICS.find(metric => metric === options.primaryMetric) ?? null;
    const compute = () => {
      const snapshot = accountStore.getLeaderboardSnapshot(undefined, { ...options, primaryMetric });
      return {
        success: true,
        scope,
        ...snapshot,
        metrics: snapshot.metrics || {}
      };
    };
    compute.serve = (ack: Snapshot) => ({ ...ack, metrics: Object.fromEntries(Object.entries(ack.metrics || {}).map(([name, rows]) => [name, withAchievementPrivacy(name, rows, viewer).map(publicLeaderboardRow)])) });
    if (scope === 'friends') {
      if (!viewer) return reply(callback, LEADERBOARD_BUSY);
      if (!allowSocialAction(viewer.id, 'leaderboard')) return reply(callback, LEADERBOARD_BUSY);
      return reply(callback, compute.serve(compute()));
    }
    reply(callback, cachedLeaderboard(`snapshot|${scope}|${primaryMetric || ''}`, viewer, compute));
  }

  function roomInviteRejection(account: Account, target: Target) {
    const targetAccount = accountStore.getAccountById(target.id);
    if (targetAccount?.privacy?.roomInvites === 'nobody') return { success: false, error: 'This player is not accepting room invites.' };
    const friendship = socialStore.friendshipBetween(account.id, target.id);
    if (friendship?.status !== 'accepted') return { success: false, error: 'Room invites are available to accepted friends.' };
    return null;
  }

  function sendRoomInvite(account: Account, target: Target, room: Room, callback: Callback) {
    const result = socialStore.createInvite({ roomId: room.publicId, roomCode: room.roomCode, roomName: room.roomName, visibility: room.visibility, senderId: account.id, recipientId: target.id });
    if (!result.success) return reply(callback, result);
    notifyAccount(target.id, { kind: 'room-invite', title: 'ROOM INVITE', body: `${account.displayName} invited you to ${room.roomName}.`, metadata: { inviteId: result.invite!.id, roomName: room.roomName, visibility: room.visibility } });
    emitSocialUpdate(account.id);
    emitSocialUpdate(target.id);
    reply(callback, result);
  }
}

export { registerSocialSocketHandlers };
