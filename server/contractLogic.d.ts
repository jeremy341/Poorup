// Presence depends only on the current negotiated responder, not on the contract settlement implementation.
type ContractNegotiation = { fromPlayerId?: string; toPlayerId?: string; lastProposerId?: string; counterDepth?: unknown };
export function contractResponderId(contract?: ContractNegotiation | null): string | undefined;
