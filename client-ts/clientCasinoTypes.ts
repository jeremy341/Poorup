export type CasinoNumber = number | string | null;
export type CasinoColor = "red" | "black" | "green";

/** A settled result is presented, never calculated by the client. */
export interface CasinoResult {
  readonly resultColor?: string;
  readonly pocket?: CasinoNumber;
  readonly net?: CasinoNumber;
  readonly spinId?: string;
  readonly transactionId?: string;
  readonly presentation?: {
    readonly reelSeed?: string;
    readonly targetIndex?: CasinoNumber;
    readonly durationMs?: CasinoNumber;
    readonly revealDeadline?: CasinoNumber;
  };
}

export interface CasinoProjection {
  readonly maxBet?: CasinoNumber;
  readonly entryFee?: CasinoNumber;
  readonly lastResult?: CasinoResult | null;
}
