export const VOTE_KICK_DURATION_MS = 30_000;
export const VOTE_KICK_COOLDOWN_MS = 60_000;
// After a vote on a target fails, passes or expires, no human can open another
// vote on that same target for this long. The initiator cooldown alone let a
// different human restart the vote at once.
export const VOTE_KICK_TARGET_COOLDOWN_MS = 300_000;

type Player = {
  id?: unknown;
  isBot?: unknown;
  bot?: unknown;
  isSpectator?: unknown;
  spectator?: unknown;
  disconnected?: unknown;
  isBankrupt?: unknown;
  bankrupt?: unknown;
  eliminated?: unknown;
  status?: unknown;
};
type IdentifiedPlayer = Player & { id: string };
type Ballot = 'yes' | 'no';
type Ballots = Record<string, Ballot>;
type Clock = number | undefined;
export type VoteStatus = 'open' | 'passed' | 'failed' | 'expired' | 'closed';
export type RoomVote = {
  voteId: string;
  targetPlayerId: string;
  initiatorId: string;
  electorate: string[];
  ballots: Ballots;
  requestIds: string[];
  openedAt: number;
  expiresAt: number;
  cooldownUntil: number;
  eligibleCount: number;
  requiredYes: number;
  status: VoteStatus;
  targetName?: string;
  removalAttempts?: number;
  removalPending?: boolean;
};
type MaybeVote = RoomVote | null | undefined;
type StartOptions = {
  players?: readonly Player[];
  initiatorId?: string;
  targetPlayerId?: string;
  now?: number;
  activeVote?: unknown;
  cooldownUntil?: number;
  targetCooldownUntil?: number;
};
type PruneOptions = { vote?: MaybeVote; players?: readonly Player[] };
type CastOptions = PruneOptions & { voterId?: string; choice?: unknown; now?: number; requestId?: unknown };
export type BallotResult =
  | { accepted: true; vote: RoomVote }
  | { accepted: false; reason: string; vote: MaybeVote };

function isFiniteTime(value: unknown): value is number {
  return Number.isFinite(value);
}

function isHuman(player: Player) {
  return Boolean(player) && !player.isBot && !player.bot;
}

function isNotSpectating(player: Player) {
  return ![player.isSpectator, player.spectator].some(Boolean);
}

function isConnected(player: Player) {
  return !player.disconnected;
}

function isNotEliminated(player: Player) {
  const eliminationFlags = [player.isBankrupt, player.bankrupt, player.eliminated];
  const eliminationStatuses = ['bankrupt', 'eliminated'];
  return !eliminationFlags.some(Boolean) && !(eliminationStatuses as readonly unknown[]).includes(player.status);
}

function hasPlayerId(player: Player) {
  return [typeof player.id === 'string', Boolean((player.id as string | null | undefined)?.length)].every(Boolean);
}

// Once a vote is open, electorate membership needs only a live, un-eliminated
// human seat. A disconnected voter keeps its place while it can reconnect.
function isActiveVoter(player: Player | null | undefined): player is IdentifiedPlayer {
  if (!player) return false;
  return [isHuman(player), isNotEliminated(player), hasPlayerId(player)].every(Boolean);
}

function isEligibleHuman(player: Player | null | undefined): player is IdentifiedPlayer {
  if (!player) return false;
  return [
    isHuman(player),
    isNotSpectating(player),
    isConnected(player),
    isNotEliminated(player),
    hasPlayerId(player),
  ].every(Boolean);
}

function isVoteStartBlocked(now: Clock, activeVote: unknown, cooldownUntil: Clock, targetCooldownUntil: Clock) {
  return [
    !isFiniteTime(now),
    Boolean(activeVote),
    hasUnexpiredCooldown(now, cooldownUntil),
    hasUnexpiredCooldown(now, targetCooldownUntil),
  ].some(Boolean);
}

function hasUnexpiredCooldown(now: Clock, cooldownUntil: Clock) {
  if (!isFiniteTime(cooldownUntil) || !isFiniteTime(now)) return false;
  return now < cooldownUntil;
}

function eligibleParticipants(humans: readonly IdentifiedPlayer[], initiatorId?: string, targetPlayerId?: string) {
  if (humans.length < 3) return null;
  const initiator = humans.find(player => player.id === initiatorId);
  const target = humans.find(player => player.id === targetPlayerId);
  if (!initiator) return null;
  if (!target) return null;
  if (initiatorId === targetPlayerId) return null;
  return { initiator, target };
}

function voteTimeState(vote: RoomVote, now: Clock): { reason: string; status?: 'expired' } | null {
  if (vote.status !== 'open') return { reason: 'vote-closed' };
  if (!isFiniteTime(now)) return { reason: 'invalid-time' };
  if (now < vote.openedAt) return { reason: 'stale-vote' };
  if (now >= vote.expiresAt) return { reason: 'vote-expired', status: 'expired' };
  return null;
}

function ballotState(vote: RoomVote, voterId: string | undefined, choice: unknown, requestId: unknown) {
  const replayKey = typeof requestId === 'string' ? `${voterId}:${requestId}` : '';
  const rejection = ballotRejection(vote, voterId, choice, replayKey);
  if (rejection) return { reason: rejection, replayKey };
  return { replayKey };
}

function ballotRejection(vote: RoomVote, voterId: string | undefined, choice: unknown, replayKey: string) {
  if (isReplay(vote, replayKey)) return 'replayed-request';
  if (!vote.electorate?.includes(voterId as string)) return 'ineligible-voter';
  if (vote.ballots?.[voterId as string]) return 'already-voted';
  if (!isBallotChoice(choice)) return 'invalid-choice';
  return '';
}

function isReplay(vote: RoomVote, replayKey: string) {
  return Boolean(replayKey) && vote.requestIds?.includes(replayKey) === true;
}

function isBallotChoice(choice: unknown) {
  return (['yes', 'no'] as readonly unknown[]).includes(choice);
}

function nextVoteStatus(vote: RoomVote, ballots: Ballots): VoteStatus {
  const yesCount = Object.values(ballots).filter(ballot => ballot === 'yes').length;
  const remaining = vote.electorate.length - Object.keys(ballots).length;
  if (yesCount >= vote.requiredYes) return 'passed';
  if (yesCount + remaining < vote.requiredYes) return 'failed';
  return 'open';
}

function nextRequestIds(vote: RoomVote, replayKey: string) {
  const previous = vote.requestIds || [];
  return replayKey ? [...previous, replayKey] : [...previous];
}

export function startRoomVoteKick({ players, initiatorId, targetPlayerId, now, activeVote, cooldownUntil, targetCooldownUntil }: StartOptions = {}): RoomVote | null {
  if (!Array.isArray(players)) return null;
  if (isVoteStartBlocked(now, activeVote, cooldownUntil, targetCooldownUntil)) return null;
  const roster: readonly Player[] = players;
  const humans = roster.filter(isEligibleHuman);
  const participants = eligibleParticipants(humans, initiatorId, targetPlayerId);
  if (!participants) return null;

  const initiator = participants.initiator.id;
  const target = participants.target.id;
  const openedAt = now as number; // The start gate requires finite time.
  const electorate = humans.filter(player => player.id !== target).map(player => player.id);
  const requiredYes = Math.floor(electorate.length / 2) + 1;
  return {
    voteId: `${initiator}:${target}:${openedAt}`,
    targetPlayerId: target,
    initiatorId: initiator,
    electorate,
    ballots: { [initiator]: 'yes' },
    requestIds: [],
    openedAt,
    expiresAt: openedAt + VOTE_KICK_DURATION_MS,
    cooldownUntil: openedAt + VOTE_KICK_COOLDOWN_MS,
    eligibleCount: electorate.length,
    requiredYes,
    status: 1 >= requiredYes ? 'passed' : 'open',
  };
}

// A seat that leaves or is eliminated mid-vote drops out of the electorate and takes its ballot with it. The threshold stays at the
// majority of the electorate that opened the vote, so losing voters can only make a pass harder. A target that left or was eliminated
// closes the vote as 'closed': it is never passed against a seat that is not there. Returns the same object when nothing changed.
export function pruneRoomVoteKick({ vote, players }: PruneOptions = {}): MaybeVote {
  if (vote?.status !== 'open' || !Array.isArray(players)) return vote;
  const roster: readonly Player[] = players;
  const target = roster.find(player => player.id === vote.targetPlayerId);
  if (!isActiveVoter(target)) return { ...vote, status: 'closed' };
  const active = new Set(roster.filter(isActiveVoter).map(player => player.id));
  const electorate = vote.electorate.filter(id => active.has(id));
  if (electorate.length === vote.electorate.length) return vote;
  const ballots = Object.fromEntries(Object.entries(vote.ballots || {}).filter(([id]) => electorate.includes(id)));
  return {
    ...vote,
    electorate,
    ballots,
    eligibleCount: electorate.length,
    status: nextVoteStatus({ ...vote, electorate }, ballots),
  };
}

// `players` is the room's live roster. When supplied, the vote is pruned
// against it before the ballot is judged, so a seat eliminated after the vote
// opened cannot cast or keep a ballot.
export function castRoomVoteKick({ vote: suppliedVote, voterId, choice, now, requestId, players }: CastOptions = {}): BallotResult {
  const vote = pruneRoomVoteKick({ vote: suppliedVote, players });
  const reject = (reason: string, currentVote = vote): BallotResult => ({ accepted: false, reason, vote: currentVote });
  if (!vote) return reject('vote-closed');
  const timing = voteTimeState(vote, now);
  if (timing?.status === 'expired') return {
    accepted: false,
    reason: timing.reason,
    vote: { ...vote, status: 'expired' },
  };
  if (timing) return reject(timing.reason);
  const ballot = ballotState(vote, voterId, choice, requestId);
  if (ballot.reason) return reject(ballot.reason);

  // The ballot gate admits only frozen electorate IDs and valid choices.
  const ballots = { ...vote.ballots, [voterId as string]: choice as Ballot };
  return {
    accepted: true,
    vote: {
      ...vote,
      ballots,
      requestIds: nextRequestIds(vote, ballot.replayKey),
      status: nextVoteStatus(vote, ballots),
    },
  };
}
