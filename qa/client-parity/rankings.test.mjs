import assert from 'node:assert/strict';
import test from 'node:test';
import { installSurfaceTestGlobals } from './surface-test-fixture.mjs';

const slots = [];
const mounted = {
  id:'rankings-page-content',
  querySelector() { return null; },
};
installSurfaceTestGlobals({
  document: { body: {}, activeElement: null, querySelector: s => s === '#rankings-page-content' ? mounted : null },
  requestAnimationFrame: () => {},
});

const {state} = await import('../../public/clientState.js');
const {installClientRenderers} = await import('../../public/clientRenderer.js');
const {renderRankingsSurface} = await import('../../public/clientRankingsView.js');
const {RANKING_ORDER} = await import('../../public/clientRankingModel.js');
installClientRenderers({rankingsPage:(node,model)=>{assert.equal(node,mounted);slots.push(model);}});

const rows = Array.from({length:25},(_,i)=>({
  accountId:'player_'+i, username:'player_'+i, displayName:'PLAYER '+i, value:100-i, games:17,wins:4,
  trend:{direction:i%2?'down':'up',delta:i%2?-1:2},
  email:'ACCOUNT-SENTINEL', history:[{note:'HISTORY-SENTINEL'}], internalId:'acct_PRIVATE',
}));
function draw() {renderRankingsSurface('#rankings-page-content');return slots.at(-1);}
function scenario(patch={}) {
  state.account=null;state.rankingSearchResults=[];state.rankingSearchExpanded=false;
  state.rankingSearchLoading=false;state.rankingSearchQuery='';state.rankingSearchError='';
  state.leaderboard={metric:'rate',scope:'all',page:0,rows,snapshots:{rate:rows},error:'',loading:false,stale:false,generatedAt:null,...patch};
}

test('the public model only projects the current ten public rows, with exact units, ordinal and trend',()=>{
  scenario({page:1});
  const result=draw();
  assert.equal(result.ledger.kind,'rows');
  assert.equal(result.ledger.rows.length,10);
  assert.deepEqual(result.page,{number:2,total:25,count:3});
  const { id, place, byline, value, trend } = result.ledger.rows[0];
  assert.deepEqual({ id, place, byline, value, trend }, {
    id: 'player_10', place: '11', byline: '@player_10 · 17 GAMES · 4 WINS', value: '90%',
    trend: { direction: 'up', label: 'TREND UP', text: 'TREND UP · +2' },
  });
  assert.equal(result.valueTone,'g300');
  assert.equal('number' in result.metric, false, 'the retired metric pager is not projected');
  assert.deepEqual(result.metric.choices.map(({id})=>id),RANKING_ORDER);
  assert.doesNotMatch(JSON.stringify(result),/SENTINEL|acct_PRIVATE|player_20/);
  state.leaderboard.page=99;
  assert.equal(draw().ledger.rows.length,5);
  assert.equal(state.leaderboard.page,2);
});

test('same snapshot/row formatter produces guest, ranked viewer and absent-viewer labels, but not account data',()=>{
  scenario({scope:'friends'});
  assert.deepEqual(draw().self,{rank:'-',tone:'g-muted',stat:'SIGN IN TO TRACK'});
  state.account={account:{id:'acct_PRIVATE', username:'player_22',passwordHash:'NEVER_SHOW',privateSettings:{}}};
  const owned=draw();
  assert.deepEqual(owned.self,{rank:'#23',tone:'green',stat:'78% · WIN RATE'});
  assert.doesNotMatch(JSON.stringify(owned),/acct_PRIVATE|NEVER_SHOW|privateSettings/);
  state.account={account:{id:'unlisted',username:'unlisted'}};
  assert.deepEqual(draw().self,{rank:'-',tone:'g-muted',stat:'NOT RANKED YET'});
});

test('the rankings ledger distinguishes loading, empty, stale and refreshing states',()=>{
  scenario({rows:[],snapshots:{},loading:true,error:'hidden'});
  assert.deepEqual(draw().ledger,{kind:'loading'});
  state.leaderboard.loading=false;
  assert.deepEqual(draw().ledger,{kind:'error',message:'hidden'});
  for(const scope of ['all','month','friends']){
    state.leaderboard.scope=scope;state.leaderboard.error='';
    const view=draw();
    assert.equal(view.ledger.kind,'empty');
    assert.equal(view.ledger.showAll,scope!=='all');
  }
  state.leaderboard={...state.leaderboard,rows,snapshots:{rate:rows},error:'Retry now.',stale:true};
  assert.equal(draw().ledger.error,'Retry now. LAST VERIFIED SNAPSHOT SHOWN.');
  state.leaderboard.loading=true;
  const refreshing=draw();
  assert.equal(refreshing.ledger.refresh,true);
  assert.equal(refreshing.ledger.error,null);
  assert.equal(refreshing.syncLabel,'REFRESHING…');
});

test('ranking searches prefer loading over an error, and project only public result fields', () => {
  scenario();
  state.rankingSearchExpanded = true;
  state.rankingSearchQuery = 'one';
  const transitions = [
    { loading: false, error: '', kind: 'empty' },
    { loading: false, error: 'Lookup failed.', kind: 'error' },
    { loading: true, error: 'Lookup failed.', kind: 'loading' },
  ];
  for (const { loading, error, kind } of transitions) {
    state.rankingSearchLoading = loading;
    state.rankingSearchError = error;
    assert.equal(draw().search.lookup.kind, kind);
  }
  state.rankingSearchLoading = false;
  state.rankingSearchError = '';
  state.rankingSearchResults=[{id:'one',displayName:'One',username:'one',history:[{}], email:'DO-NOT-render'}];
  assert.deepEqual(draw().search,{expanded:true,query:'one',lookup:{kind:'results',players:[{id:'one',displayName:'One',username:'one'}]}});
});
