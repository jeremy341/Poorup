import { lazy, Suspense, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../lib/api';
import { formatCount, formatSeconds, formatPercent, formatUtc } from '../lib/format';
import { failureCopy } from '../lib/failure';
import { windowBuckets } from '../lib/buckets';
import { readRange } from '../lib/ranges';
import { useAdminResource } from '../lib/useAdminResource';
import { useShellStatus } from '../shell/AppShell';
import type { RangeKey } from '../lib/types';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { RangeControl } from '../components/ui/RangeControl';
import { StatTile } from '../components/ui/StatTile';
import { StateDisplay } from '../components/ui/StateDisplay';
import { ChartSkeleton } from '../components/charts/ChartSkeleton';
import { failureState, measureWord, tileValue } from './tileValue';
import { DeniedGate } from './pageStates';
import {
  AnalyticsFootprint, AnalyticsTabs, DeskSection, RollupNotices, asCount, definitionFor, measureFootnote, measureState,
  readFirstBreakdown, type Measure,
} from './analyticsShared';

// The chart code (chart.js) loads only when this page is opened, not with the admin's main bundle.
const MatchHealthChart = lazy(() => import('../components/charts/MatchHealthChart'));

interface MatchHealthView {
  startedMatches?: number;
  completedMatches?: number;
  stalledMatches?: number;
  starts?: number;
  completions?: number;
  stalls?: number;
  completionRate?: Measure;
  durationMedian?: Measure;
  durationP95?: Measure;
  reconnectRate?: Measure;
  afkRate?: Measure;
  bankruptcies?: Measure;
  comebacks?: Measure;
  denominators?: { startedMatches?: number; completedRounds?: number };
}

export function MatchHealthPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRange = searchParams.get('range');
  const range: RangeKey = readRange(rawRange);

  // Keep a hand-edited or retired range from lingering in the URL and being shared onward.
  useEffect(() => {
    if (rawRange !== null && rawRange !== range) {
      setSearchParams(previous => {
        const next = new URLSearchParams(previous);
        next.set('range', range);
        return next;
      }, { replace: true });
    }
  }, [rawRange, range, setSearchParams]);

  const load = useCallback((signal: AbortSignal) => api.balance('match-health', range, signal), [range]);
  const balance = useAdminResource(load, 60_000);
  useShellStatus({
    iso: balance.updatedAt,
    refreshing: balance.refreshing,
    stale: balance.result.status === 'failure' || balance.result.data?.dataQuality?.stale === true,
    refresh: balance.refresh,
  });

  const data = balance.result.data;
  const view = data ? readFirstBreakdown<MatchHealthView>(data) : undefined;
  const failure = balance.result.status === 'failure' ? balance.result.error : null;
  const fromFailure = failure !== null;
  const stale = fromFailure || data?.dataQuality?.stale === true;
  const flag = stale ? 'stale' : undefined;
  const started = asCount(view?.startedMatches ?? view?.starts);
  const completed = asCount(view?.completedMatches ?? view?.completions);
  const stalled = asCount(view?.stalledMatches ?? view?.stalls);
  const buckets = data ? windowBuckets(range, data.series ?? [], data.generatedAt) : [];

  // A denied session sees the shared gate and the tabs for navigation, and no data.
  if (failure?.kind === 'denied') {
    return (
      <div className="page-stack">
        <PageHeader title="Match health" eyebrow="Analytics" />
        <AnalyticsTabs range={range} />
        <DeniedGate refresh={balance.refresh} />
      </div>
    );
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Match health"
        eyebrow="Analytics"
        description="Starts, completions, stalls, reconnects and AFK, from the analytics rollup."
        meta={data?.generatedAt ? <span className="verdict-meta">Rollup generated {formatUtc(data.generatedAt)}</span> : undefined}
        actions={<RangeControl range={range} onSelect={next => setSearchParams(previous => {
          const params = new URLSearchParams(previous);
          params.set('range', next);
          return params;
        })} />}
      >
        <AnalyticsTabs range={range} />
      </PageHeader>

      {balance.result.status === 'loading' && !data ? <><StateDisplay state="loading" /><AnalyticsFootprint groups={[4, 4, 2]} /></> : null}
      {failure ? (
        <>
          <StateDisplay state={failureState(failure.kind, data !== undefined)} {...failureCopy(failure, 'Match health')}
            detail={data ? 'Showing the last good snapshot while the live refresh is failing.' : failureCopy(failure, 'Match health').detail} />
          {data ? null : <AnalyticsFootprint groups={[4, 4, 2]} />}
        </>
      ) : null}

      {data ? (
        <div className={stale ? 'stack is-stale' : 'stack'}>
          <RollupNotices data={data} />

          <DeskSection id="activity-heading" title="Match activity" note="Starts and completions per bucket for the selected window. A bucket the rollup did not report is a gap marked not recorded, never zero.">
            <Card>
              {buckets.length > 0
                ? <Suspense fallback={<ChartSkeleton height={220} />}><MatchHealthChart range={range} slots={buckets} /></Suspense>
                : <p className="chart-empty">No series points recorded in this window.</p>}
            </Card>
          </DeskSection>

          <DeskSection id="outcomes-heading" title="Outcomes" note="Counts are measured in the selected window. A blank value means the rollup did not report it.">
            <div className="tile-grid--four">
              <StatTile id="started" label="Matches started" flag={false} footnote="Counted in the selected window."
                value={tileValue(started, formatCount(started))} state={flag ?? (started === undefined ? 'unobserved' : 'zero')} />
              <StatTile id="completed" label="Completed" flag={false} footnote="Counted in the selected window."
                value={tileValue(completed, formatCount(completed))} state={flag ?? (completed === undefined ? 'unobserved' : 'zero')} />
              <StatTile id="stalled" label="Stalled" flag={false} footnote="Counted in the selected window."
                value={tileValue(stalled, formatCount(stalled))} state={flag ?? (stalled === undefined ? 'unobserved' : 'zero')} />
              <StatTile id="completion-rate" label="Completion rate" flag={false}
                value={tileValue(view?.completionRate?.value, formatPercent(view?.completionRate?.value), measureWord(view?.completionRate))}
                state={flag ?? measureState(view?.completionRate)}
                definition={definitionFor(view?.completionRate, 'completed / started')} footnote={measureFootnote(view?.completionRate)} />
            </div>
          </DeskSection>

          <DeskSection id="recovery-heading" title="Reconnect and AFK" note="Both rates use started matches as the denominator. A rate is only shown when that denominator exists.">
            <div className="tile-grid--four">
              <StatTile id="reconnect-rate" label="Reconnect rate" flag={false}
                value={tileValue(view?.reconnectRate?.value, formatPercent(view?.reconnectRate?.value), measureWord(view?.reconnectRate))}
                state={flag ?? measureState(view?.reconnectRate)}
                definition={definitionFor(view?.reconnectRate, 'reconnects / started')} footnote={measureFootnote(view?.reconnectRate)} />
              <StatTile id="afk-rate" label="AFK rate" flag={false}
                value={tileValue(view?.afkRate?.value, formatPercent(view?.afkRate?.value), measureWord(view?.afkRate))}
                state={flag ?? measureState(view?.afkRate)}
                definition={definitionFor(view?.afkRate, 'AFK seats / started')} footnote={measureFootnote(view?.afkRate)} />
              <StatTile id="bankruptcies" label="Bankruptcies" flag={false}
                value={tileValue(view?.bankruptcies?.value, formatCount(view?.bankruptcies?.value), measureWord(view?.bankruptcies))}
                state={flag ?? measureState(view?.bankruptcies)}
                definition={definitionFor(view?.bankruptcies, 'Recorded events')} footnote={measureFootnote(view?.bankruptcies)} />
              <StatTile id="comebacks" label="Comebacks" flag={false}
                value={tileValue(view?.comebacks?.value, formatCount(view?.comebacks?.value), measureWord(view?.comebacks))}
                state={flag ?? measureState(view?.comebacks)}
                definition={definitionFor(view?.comebacks, 'Recorded events')} footnote={measureFootnote(view?.comebacks)} />
            </div>
          </DeskSection>

          <DeskSection id="duration-heading" title="Match length" note="Durations are shown with their recorded sample counts.">
            <div className="tile-grid">
              <StatTile id="duration-median" label="Median match length" flag={false}
                value={tileValue(view?.durationMedian?.value, formatSeconds(view?.durationMedian?.value), measureWord(view?.durationMedian))}
                state={flag ?? measureState(view?.durationMedian)}
                sampleSize={asCount(view?.durationMedian?.sampleSize)}
                footnote={asCount(view?.durationMedian?.sampleSize) === 0 ? 'No duration samples were recorded in this window.' : measureFootnote(view?.durationMedian)} />
              <StatTile id="duration-p95" label="P95 match length" flag={false}
                value={tileValue(view?.durationP95?.value, formatSeconds(view?.durationP95?.value), measureWord(view?.durationP95))}
                state={flag ?? measureState(view?.durationP95)}
                sampleSize={asCount(view?.durationP95?.sampleSize)}
                footnote={asCount(view?.durationP95?.sampleSize) === 0 ? 'No duration samples were recorded in this window.' : measureFootnote(view?.durationP95)} />
            </div>
            {view?.denominators ? (
              <p className="panel-description">
                Rollup denominators: {formatCount(view.denominators.startedMatches)} started matches,
                {' '}{formatCount(view.denominators.completedRounds)} completed rounds.
              </p>
            ) : null}
            {!view ? <StateDisplay compact state="unobserved" detail="This server did not include a match-health breakdown in the rollup response." /> : null}
          </DeskSection>
        </div>
      ) : null}
    </div>
  );
}
