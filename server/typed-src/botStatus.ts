// The bot-provider and bot-status payloads the server broadcasts. Public fields only: credentials, quota details and raw errors stay out.

import type { AdvisorStatus } from './botAdvisorTypes.js';
import type { BotActor } from './botApiTypes.js';

type StatusInput = Readonly<{ state?: unknown; reason?: unknown; revision?: unknown }>;
type ProviderHealth = Readonly<{ state?: unknown }>;
type AdvisorReader = {
  getHealth?(): ProviderHealth | null | undefined;
  getPublicStatus?(): unknown;
};
type BotStatusRoom = { settings: { botBrain?: string; botDifficulty?: string } };
type PublicBot = { id: BotActor['id']; nickname?: string };
type BotState = 'thinking' | 'chosen';
type DecisionStatus = Readonly<{
  brain?: string;
  difficulty?: string;
  provider?: string | null;
  fallback?: boolean;
  fallbackReason?: unknown;
  actionId?: string | null;
  sequence?: number | null;
  decisionSequence?: number | null;
  latencyMs?: number | null;
}>;
type PublicFallback = 'no-ai-mode' | 'house-policy' | 'credits-exhausted' | 'game-budget' | 'process-budget' | 'provider-cooldown' | 'provider-unavailable';

// Keep provider credentials, billing/quota details, and raw error text out
// of the room-wide event. The private match trace retains the exact reason.
const PUBLIC_FALLBACK_REASONS = new Map<string, PublicFallback>([
  ['no-ai-mode', 'no-ai-mode'],
  ['auction-policy', 'house-policy'],
  ['phase-resolution', 'house-policy'],
  ['deterministic-advisor', 'house-policy'],
  ['quota', 'credits-exhausted'],
  ['quota-exhausted', 'credits-exhausted'],
  ['game-budget', 'game-budget'],
  ['process-budget', 'process-budget'],
  ['circuit-open', 'provider-cooldown'],
  ['rate-limit', 'provider-cooldown']
]);

const PROVIDER_STATES: ReadonlySet<unknown> = new Set<AdvisorStatus['state']>(['healthy', 'unconfigured', 'quota-exhausted', 'cooldown']);
const PROVIDER_REASONS: ReadonlySet<unknown> = new Set<AdvisorStatus['reason']>(['credits-exhausted', 'missing-credentials', 'provider-cooldown']);

export function safeBotProviderStatus(input: unknown = {}): AdvisorStatus {
  const status = input as StatusInput;
  const state = PROVIDER_STATES.has(status.state) ? status.state as AdvisorStatus['state'] : 'unconfigured';
  const reason = PROVIDER_REASONS.has(status.reason) ? status.reason as AdvisorStatus['reason'] : null;
  const revision = Number.isFinite(Number(status.revision)) ? Math.max(0, Math.floor(Number(status.revision))) : 0;
  return { state, revision, reason };
}

function legacyProviderReason(health: ProviderHealth | null | undefined) {
  if (health?.state === 'quota-exhausted') return 'credits-exhausted';
  if (health?.state === 'unconfigured') return 'missing-credentials';
  if (health?.state === 'open') return 'provider-cooldown';
  return null;
}

export function readBotProviderStatus(advisor: unknown) {
  const botAdvisor = advisor as AdvisorReader | null | undefined;
  if (typeof botAdvisor?.getPublicStatus === 'function') return safeBotProviderStatus(botAdvisor.getPublicStatus());
  const health = typeof botAdvisor?.getHealth === 'function' ? botAdvisor.getHealth() : null;
  return safeBotProviderStatus({ state: health?.state, reason: legacyProviderReason(health), revision: 0 });
}

function publicBotFallbackReason(reason: unknown): PublicFallback | null {
  const key = String(reason || '').toLowerCase();
  if (!key) return null;
  return PUBLIC_FALLBACK_REASONS.get(key) || 'provider-unavailable';
}

function botMode(room: BotStatusRoom, details: DecisionStatus) {
  return {
    brain: details.brain || room.settings.botBrain || 'auto',
    difficulty: details.difficulty || room.settings.botDifficulty || 'table',
  };
}

export function botStatusPayload(advisor: unknown, room: BotStatusRoom, bot: PublicBot, state: BotState, details: DecisionStatus) {
  const botAdvisor = advisor as AdvisorReader;
  const health = typeof botAdvisor.getHealth === 'function' ? botAdvisor.getHealth() : null;
  return {
    playerId: bot.id,
    nickname: bot.nickname,
    state,
    ...botMode(room, details),
    provider: details.provider === 'ai' ? 'ai' : 'deterministic',
    fallback: details.fallback === true,
    fallbackReason: publicBotFallbackReason(details.fallbackReason),
    actionId: details.actionId || null,
    decisionSequence: details.sequence || details.decisionSequence || null,
    latencyMs: details.latencyMs || 0,
    healthState: health?.state === 'healthy' ? 'ready' : 'fallback'
  };
}
