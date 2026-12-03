// Picks the short, diverse list of planner-ranked candidates that is shown to the AI advisor, keeping mandatory and rescue options.

export type ShortlistCandidate = {
  id: string;
  kind?: string;
  choiceId?: unknown;
  score?: unknown;
  futureScore?: unknown;
};

export type ShortlistEvaluation = { projectionStatus?: string; score?: unknown; expectedValue?: unknown };
type EvaluationEntry<Evaluation> = { candidate?: Pick<ShortlistCandidate, 'id'> | null; evaluation?: Evaluation | null } | null | undefined;
export type EvaluationSource<Evaluation extends ShortlistEvaluation> =
  ReadonlyMap<string, Evaluation> | readonly EvaluationEntry<Evaluation>[] | Readonly<Record<string, Evaluation | null | undefined>>;

type RankedCandidate<Candidate> = { candidate: Candidate; index: number; score: number };
type Selection<Candidate> = { selected: RankedCandidate<Candidate>[]; selectedIds: Set<number>; families: Set<string> };
type Diversification<Candidate> = {
  selection: Selection<Candidate>;
  ranked: readonly RankedCandidate<Candidate>[];
  mandatory: readonly RankedCandidate<Candidate>[];
  phase: string;
  limit: number;
};
type ShortlistOptions = { phase?: string; maxCandidates?: unknown };

const RESCUE_CANDIDATE_KINDS = new Set<string | undefined>(['bankruptcy', 'end-turn', 'end-finance-window', 'roll', 'sell', 'mortgage', 'unmortgage', 'bank-repay', 'loan', 'repay']);
const CANDIDATE_FAMILIES = new Map<string | undefined, string>([
  ['sell', 'liquidation'], ['mortgage', 'liquidation'], ['unmortgage', 'liquidation'], ['bank-repay', 'debt'], ['repay', 'debt'], ['loan', 'debt'],
  ['build', 'development'], ['trade', 'trade'], ['contract-propose', 'contract'], ['choice', 'choice'], ['auction-bid', 'auction'], ['auction-wait', 'auction'],
  ['market', 'market'], ['open-margin', 'market'], ['reduce-margin', 'market'], ['open-short', 'market'], ['cover-short', 'market'], ['settle-short-default', 'debt'], ['open-option', 'market'], ['exercise-option', 'market'], ['close-position', 'market'],
  ['casino', 'casino'], ['jail-fine', 'jail'], ['jail-free', 'jail'], ['roll', 'turn'], ['end-turn', 'turn'], ['end-finance-window', 'turn'], ['bankruptcy', 'terminal']
]);

export function candidateEvaluation<Evaluation extends ShortlistEvaluation>(
  candidate: Pick<ShortlistCandidate, 'id'> | null | undefined,
  evaluations: EvaluationSource<Evaluation> | null | undefined,
): Evaluation | null {
  const candidateId = candidate ? candidate.id : '';
  if (!candidateId) return null;
  if (!evaluations) return null;
  if (evaluations instanceof Map) return mapEvaluation(evaluations as ReadonlyMap<string, Evaluation>, candidateId);
  if (Array.isArray(evaluations)) return arrayEvaluation(evaluations as readonly EvaluationEntry<Evaluation>[], candidateId);
  return objectEvaluation(evaluations as Readonly<Record<string, Evaluation | null | undefined>>, candidateId);
}

function mapEvaluation<Evaluation>(evaluations: ReadonlyMap<string, Evaluation>, candidateId: string) {
  return evaluations.get(candidateId) || null;
}

function arrayEvaluation<Evaluation>(evaluations: readonly EvaluationEntry<Evaluation>[], candidateId: string) {
  const entry = evaluations.find(item => hasCandidateId(item, candidateId));
  return entry ? entry.evaluation || null : null;
}

function objectEvaluation<Evaluation>(evaluations: Readonly<Record<string, Evaluation | null | undefined>>, candidateId: string) {
  if (typeof evaluations !== 'object') return null;
  return evaluations[candidateId] || null;
}

function hasCandidateId(entry: EvaluationEntry<unknown>, candidateId: string) {
  return Boolean(entry && entry.candidate && entry.candidate.id === candidateId);
}

function shortlistScore(candidate: ShortlistCandidate, evaluations: EvaluationSource<ShortlistEvaluation>) {
  const evaluation = candidateEvaluation(candidate, evaluations);
  // An 'unsupported' planner evaluation carries no information and scores 0 by construction.
  // Letting that 0 override the curated score sorted every auction to declaration order (bid first), so bots
  // bid regardless of affordability and the tournament stalled. Unplanned and synthetic evaluations are unaffected.
  const unsupported = evaluation?.projectionStatus === 'unsupported';
  const score = Number(unsupported
    ? (candidate?.futureScore ?? candidate?.score)
    : (evaluation?.score ?? evaluation?.expectedValue ?? candidate?.futureScore ?? candidate?.score));
  return Number.isFinite(score) ? score : 0;
}

function candidateFamily(candidate: ShortlistCandidate, phase: string) {
  if (candidate?.kind === 'choice') return choiceCandidateFamily(candidate, phase);
  return CANDIDATE_FAMILIES.get(candidate?.kind) || `kind:${String(candidate?.kind || 'unknown')}`;
}

function choiceCandidateFamily(candidate: ShortlistCandidate, phase: string) {
  const idParts = String(candidate.id || '').split(':');
  const choiceKind = String(candidate.choiceId || '').split(':')[0];
  if (phase === 'payment') return `payment:${choiceKind || idParts[1] || idParts[0] || 'unknown'}`;
  if (idParts[0] === 'debt' && idParts[1]) return `choice:${idParts[1]}`;
  if (['trade', 'contract', 'sponsorship', 'vote'].includes(idParts[0])) return `choice:${idParts[0]}`;
  return `choice:${choiceKind || idParts[0] || 'unknown'}`;
}

function firstActionIdPart(value: unknown) {
  return String(value || '').split(':')[0];
}

function secondActionIdPart(value: unknown) {
  return String(value || '').split(':')[1] || '';
}

function choiceActionKind(candidate: ShortlistCandidate) {
  if (!candidate) return '';
  const choiceKind = firstActionIdPart(candidate.choiceId);
  if (choiceKind) return choiceKind;
  const actionKind = firstActionIdPart(candidate.id);
  if (actionKind !== 'debt') return actionKind;
  return secondActionIdPart(candidate.id);
}

export function actionKindFromId(actionId: unknown) {
  const [prefix, detail] = String(actionId || '').split(':');
  if (prefix === 'debt' && ['mortgage', 'sell', 'loan', 'bankruptcy'].includes(detail)) return `debt-${detail}`;
  return /^[a-z][a-z0-9-]{0,30}$/i.test(prefix || '') ? prefix.toLowerCase() : 'unknown';
}

function candidateLimit(maxCandidates: unknown) {
  const requestedLimit = Number(maxCandidates);
  return Math.max(0, Math.floor(Number.isFinite(requestedLimit) ? requestedLimit : 32));
}

function rankShortlistEntries<Candidate extends ShortlistCandidate>(source: readonly Candidate[], evaluations: EvaluationSource<ShortlistEvaluation>) {
  return source.map((candidate, index) => ({ candidate, index, score: shortlistScore(candidate, evaluations) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

function rescueKind(candidate: ShortlistCandidate) {
  if (candidate?.kind === 'choice') return choiceActionKind(candidate);
  return candidate?.kind;
}

function terminalCandidate(entry: RankedCandidate<ShortlistCandidate>) {
  const kind = rescueKind(entry.candidate);
  return kind === 'bankruptcy' || kind === 'end-turn' || kind === 'end-finance-window';
}

function requiredShortlistEntries<Candidate extends ShortlistCandidate>(ranked: readonly RankedCandidate<Candidate>[]) {
  const mandatoryByKind = new Map<string | undefined, RankedCandidate<Candidate>>();
  ranked.forEach(entry => {
    const kind = rescueKind(entry.candidate);
    if (RESCUE_CANDIDATE_KINDS.has(kind) && !mandatoryByKind.has(kind)) mandatoryByKind.set(kind, entry);
  });
  return [...mandatoryByKind.values()].sort((a, b) => Number(terminalCandidate(b)) - Number(terminalCandidate(a))
    || b.score - a.score || a.index - b.index);
}

function addShortlistEntry<Candidate>(selection: Selection<Candidate>, entry: RankedCandidate<Candidate>) {
  if (!entry || selection.selectedIds.has(entry.index)) return;
  selection.selected.push(entry);
  selection.selectedIds.add(entry.index);
}

function isMandatoryEntry<Candidate>(entry: RankedCandidate<Candidate>, mandatory: readonly RankedCandidate<Candidate>[]) {
  return mandatory.some(item => item.index === entry.index);
}

function initialShortlistSelection<Candidate>(ranked: readonly RankedCandidate<Candidate>[], mandatory: readonly RankedCandidate<Candidate>[], limit: number) {
  const selection: Selection<Candidate> = { selected: [], selectedIds: new Set(), families: new Set() };
  mandatory.forEach(entry => addShortlistEntry(selection, entry));
  for (const entry of ranked) {
    if (selection.selected.length >= limit) break;
    addShortlistEntry(selection, entry);
  }
  return selection;
}

function selectionFamilies(selected: readonly RankedCandidate<ShortlistCandidate>[], phase: string) {
  return new Set(selected.map(entry => candidateFamily(entry.candidate, phase)));
}

function replaceLowestOptionalCandidate<Candidate extends ShortlistCandidate>(selection: Selection<Candidate>, mandatory: readonly RankedCandidate<Candidate>[], phase: string) {
  let replaceIndex = selection.selected.length - 1;
  while (replaceIndex >= 0 && isMandatoryEntry(selection.selected[replaceIndex], mandatory)) replaceIndex -= 1;
  if (replaceIndex < 0) return;
  selection.selectedIds.delete(selection.selected[replaceIndex].index);
  selection.selected.splice(replaceIndex, 1);
  selection.families = selectionFamilies(selection.selected, phase);
}

function diversifyShortlist<Candidate extends ShortlistCandidate>({ selection, ranked, mandatory, phase, limit }: Diversification<Candidate>) {
  selection.families = selectionFamilies(selection.selected, phase);
  for (const entry of ranked) {
    const family = candidateFamily(entry.candidate, phase);
    if (selection.families.has(family)) continue;
    if (selection.selected.length >= limit) replaceLowestOptionalCandidate(selection, mandatory, phase);
    if (selection.selected.length < limit || isMandatoryEntry(entry, mandatory)) addShortlistEntry(selection, entry);
    selection.families.add(family);
  }
  return selection.selected;
}

function selectedShortlistCandidates<Candidate extends ShortlistCandidate>(source: readonly Candidate[], evaluations: EvaluationSource<ShortlistEvaluation>, phase: string, limit: number) {
  const ranked = rankShortlistEntries(source, evaluations);
  const required = requiredShortlistEntries(ranked);
  const mandatory = limit ? required.slice(0, limit) : [];
  const selection = initialShortlistSelection(ranked, mandatory, limit);
  return diversifyShortlist({ selection, ranked, mandatory, phase, limit })
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

function omittedCandidatesByKind<Candidate extends ShortlistCandidate>(source: readonly Candidate[], ordered: readonly RankedCandidate<Candidate>[]) {
  const included = new Set(ordered.map(entry => entry.index));
  const omittedByKind: Record<string, number> = {};
  source.forEach((candidate, index) => {
    if (!included.has(index)) {
      const kind = String(candidate?.kind || 'unknown');
      omittedByKind[kind] = (omittedByKind[kind] || 0) + 1;
    }
  });
  return omittedByKind;
}

export function shortlistAdvisorCandidates<Candidate extends ShortlistCandidate = ShortlistCandidate>(
  candidates: readonly Candidate[] = [],
  evaluations: EvaluationSource<ShortlistEvaluation> = new Map(),
  { phase = 'pre-roll', maxCandidates = 32 }: ShortlistOptions = {},
) {
  const source: readonly Candidate[] = Array.isArray(candidates) ? candidates : [];
  const limit = candidateLimit(maxCandidates);
  const ordered = selectedShortlistCandidates(source, evaluations, phase, limit);
  const omittedByKind = omittedCandidatesByKind(source, ordered);
  return {
    candidates: ordered.map(entry => entry.candidate),
    totalCount: source.length,
    omittedCount: source.length - ordered.length,
    omittedByKind
  };
}
