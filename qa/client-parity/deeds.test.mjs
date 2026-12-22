import assert from 'node:assert/strict';
import test from 'node:test';
globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }) };
const card = { dataset: {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], innerHTML: '' };
globalThis.document = { querySelector: () => card, activeElement: null };
const { installClientRenderers } = await import('../../public/clientRenderer.js');
const { configureDeedDetail, renderDeedDetail, tradeDeedActionHTML } = await import('../../public/clientDeedDetailUi.js');
const { TILES } = await import('../../public/clientBoardData.js');
const { state } = await import('../../public/clientState.js');
let view;
installClientRenderers({ propertyDeed: (_,model) => { view = model; card.dataset.clientRenderer = 'react'; } });
const property = TILES.find(tile => tile.kind === 'property');
const commands = [];
configureDeedDetail({ emitServer: (event,payload) => commands.push([event,payload]) });

function display({ owned=true, level=0, mortgaged=false, actions={}, rent=28 } = {}) {
  Object.assign(state, { players:[{id:'p1',cash:400}], houses:{[property.i]:2}, owners:{[property.i]:owned ? 'p1':'p2'},
    deedDetail:property.i, mortgaged:{[property.i]:mortgaged},
    serverTiles:[{ index:property.i, houseCount:level, currentRent:rent, propertyActions:actions }] });
  renderDeedDetail(); return view;
}
test('uses the authoritative current quote and level, not a local house count or a guessed price',()=>{
  const model=display({level:0,rent:17});
  assert.equal(model.currentRent,'$17');assert.equal(model.steps.length,6);
  assert.deepEqual(model.steps.filter(row=>row.current).map(row=>row.label),['BASE RENT']);
  assert.equal(model.controls.sell.kind,'deed');
  assert.equal(model.controls.sell.enabled,false);
  assert.match(model.controls.sell.note,/unavailable/);
  assert.equal(model.controls.build.enabled,false);
});
test('mortgage, redemption and sell retain the exact management payload and disabled explanation',()=>{
  const m=display({actions:{mortgage:{enabled:false,reason:'Committed collateral.'}}});
  assert.equal(m.mortgage.enabled,false);assert.equal(m.mortgage.reason,'Committed collateral.');
  let v=display({actions:{mortgage:{enabled:true,cost:24}}});assert.equal(v.mortgage.label,'MORTGAGE +$24');
  v.onAction('mortgage',null);
  v=display({mortgaged:true,actions:{unmortgage:{enabled:true,cost:27}}});assert.equal(v.mortgage.label,'UNMORTGAGE $27');
  v.onAction('mortgage',null);
  v=display({level:5,actions:{sellHouse:{enabled:true,cost:19}}});
  assert.equal(v.controls.sell.label,'SELL HOTEL');assert.equal(v.controls.sell.credit,19);
  v.onAction('sell',null);
  assert.deepEqual(commands.slice(-3),['mortgage','unmortgage','sell-house'].map(action=>['manage-property',{tileIndex:property.i,action}]));
});
test('the server sibling level controls the mortgage explanation without overriding a specific refusal',()=>{
  const sibling=TILES.find(tile=>tile.kind==='property' && tile.group===property.group && tile.i!==property.i);
  const mortgage={enabled:false,reason:'You cannot mortgage this property right now.'};
  display({actions:{mortgage}});
  state.houses={ [sibling.i]:0 };
  const deed=state.serverTiles[0];
  state.serverTiles=[deed,{index:sibling.i,houseCount:1}];
  renderDeedDetail();
  assert.equal(view.mortgage.enabled,false);
  assert.equal(view.mortgage.reason,'Sell all buildings in this color set before mortgaging.');

  state.serverTiles=[{...deed,propertyActions:{mortgage:{...mortgage,reason:'Collateral is committed.'}}},state.serverTiles[1]];
  renderDeedDetail();
  assert.equal(view.mortgage.reason,'Collateral is committed.');

  state.houses={ [sibling.i]:2 };
  state.serverTiles=[deed,{index:sibling.i,houseCount:0}];
  renderDeedDetail();
  assert.equal(view.mortgage.reason,'You cannot mortgage this property right now.');
});

test('a rival sees a readable schedule but no controls', () => {
  const v=display({owned:false,level:2});assert.equal(v.mortgage,null);assert.equal(v.controls,null);
  assert.equal(v.trade,null);assert.equal(v.airportFees,null);
  assert.deepEqual(v.steps.filter(t=>t.current).map(t=>t.label),['2 HOUSES']);
});

test('railroad and utility cards share the React mount with their own marks, schedule and deed sale', () => {
  const originalFlights=state.flights;
  const [airport]=TILES.filter(t=>t.kind==='railroad');
  Object.assign(state,{ flights:{ enabled:true, defaultFare:100, maxFee:200, options:[] },
    owners:{[airport.i]:'p1'}, mortgaged:{}, serverTiles:[{ index:airport.i, departureFee:60 }], deedDetail:airport.i });
  renderDeedDetail();
  assert.equal(card.dataset.clientRenderer,'react');
  assert.equal(view.statLabel,'CURRENT RENT');
  assert.deepEqual(view.icon,{kind:'airport'});assert.deepEqual(view.pips,{kind:'airport'});
  assert.deepEqual(view.steps.map(row=>[row.label,row.rent,row.current]),
    [['1 AIRPORT',25,true],['2 AIRPORTS',50,false],['3 AIRPORTS',100,false],['4 AIRPORTS',200,false]]);
  assert.equal(view.controls,null);assert.equal(view.trade.label,'SELL DEED');
  assert.deepEqual(view.airportFees.block.rows.map(row=>row.value),['$60','$100']);
  assert.deepEqual(view.airportFees.disclosure,{open:false});
  state.owners={[airport.i]:'p2'};renderDeedDetail();
  assert.equal(view.trade,null);
  assert.deepEqual([view.airportFees.block.departure,view.airportFees.block.arrival,view.airportFees.block.standard],['$60','$100','$100']);
  state.flights={ ...state.flights, enabled:false };renderDeedDetail();
  assert.equal(view.airportFees,null);

  for (const name of ['ELECTRIC COMPANY','WATER COMPANY']) {
    const tile=TILES.find(t=>t.name===name);
    state.deedDetail=tile.i;renderDeedDetail();
    assert.equal(view.statLabel,'RENT MULTIPLIER');
    assert.equal(view.icon.kind,'sprite');assert.equal(view.icon.size,4);assert.equal(view.pips.size,2);
    assert.deepEqual(view.steps.map(row=>row.rent),['4× DICE','10× DICE']);
  }
  state.flights=originalFlights;
  assert.equal(display({}).name,property.name);
  assert.equal(view.icon,null);assert.equal(view.pips,null);
});

test('the original renderer still writes the airport deed as HTML', async () => {
  const { airportFeesHTML } = await import('../../public/clientFlightUi.js');
  const [airport]=TILES.filter(t=>t.kind==='railroad');
  const originalFlights=state.flights;
  Object.assign(state,{ flights:{ enabled:true, defaultFare:100, maxFee:200, options:[] }, serverTiles:[] });
  assert.match(airportFeesHTML(airport,false),/DEPARTURE \$100 · ARRIVAL \$100/);
  state.flights=originalFlights;
});

test('a refused deed command stays with the correct card, uses shared error copy and clears on success',()=>{
  let acknowledge, announcement, captured=0;
  configureDeedDetail({
    emitServer: (_event,_payload,ack)=>{acknowledge=ack;},
    captureActionStatusNode:()=>{captured++;},
    announceActionStatus:(message,node)=>{announcement=[message,node];},
    renderAll:renderDeedDetail
  });
  const button={id:'deed-detail-mortgage'};
  const v=display({actions:{mortgage:{enabled:true,cost:24}}});
  v.onAction('mortgage',button);
  acknowledge({success:false,error:'REQUEST_ID_EXPIRED'});
  assert.equal(view.actionNotice,'That action already went through or timed out. Check the table and try again.');
  assert.deepEqual(announcement,['REQUEST_ID_EXPIRED',null]);
  assert.equal(captured,0,'legacy DOM is never inserted into this React root');
  view.onAction('mortgage',button);
  acknowledge({success:true});
  assert.equal(view.actionNotice,'');
});

test('group deed rent excludes mortgaged siblings and does not highlight paused rent', async () => {
  const { deedCurrentRentLabel, deedLadderHTML } = await import('../../public/clientDeedsRender.js');
  const currentRow = tile => deedLadderHTML(tile).match(/<[^>]*class="[^"]*deed-detail-row is-current[^"]*"[^>]*>.*?<\/div>/s)?.[0] ?? '';
  for (const [kind, both, one] of [['railroad', '$50', '$25'], ['utility', '10× DICE ROLL', '4× DICE ROLL']]) {
    const [active, sibling] = TILES.filter(tile => tile.kind === kind);
    Object.assign(state, {
      owners: { [active.i]: 'p1', [sibling.i]: 'p1' }, mortgaged: {}, serverTiles: [],
    });
    assert.equal(deedCurrentRentLabel(active), both);
    state.mortgaged[sibling.i] = true;
    assert.equal(deedCurrentRentLabel(active), one, kind + ' rent excludes a mortgaged sibling');
    assert.match(currentRow(active), kind === 'utility' ? /1 UTILITY/ : /1 (AIRPORT|RAILROAD)/);
    assert.equal(deedCurrentRentLabel(sibling), kind === 'utility' ? '—' : '$0');
    assert.equal(currentRow(sibling), '');
    state.mortgaged[sibling.i] = false;
    assert.equal(deedCurrentRentLabel(active), both);
  }
});

test('a mortgaged color deed keeps its schedule without a current rent tier', () => {
  const paused = display({ mortgaged: true, rent: 0 });
  assert.equal(paused.currentRent, '$0');
  assert.equal(paused.steps.length, 6);
  assert.equal(paused.steps.some(step => step.current), false);
  assert.equal(display({ rent: 2 }).steps.filter(step => step.current).length, 1);
});

test('both renderers preserve the same property trade availability and explanation', () => {
  const tradeCases = [
    [undefined, false, 'Property trade is unavailable right now.', 'Property trade is unavailable right now.'],
    [{ enabled: false, reason: 'Collateral <pending> & held.' }, false, 'Collateral <pending> & held.', 'Collateral &lt;pending&gt; &amp; held.'],
    [{ enabled: true }, true, 'Offer this deed in a trade and agree on the price.', 'Offer this deed in a trade and agree on the price.'],
  ];
  for (const [tradeDeed, enabled, note, htmlNote] of tradeCases) {
    const fixture = { actions: tradeDeed ? { tradeDeed } : {} };
    const { sell } = display(fixture).controls;
    assert.deepEqual({ enabled: sell.enabled, label: sell.label, note: sell.note }, { enabled, label: 'SELL DEED', note });
    const markup = tradeDeedActionHTML({ mine: true, action: tradeDeed });
    const button = markup.match(/<button[^>]+id="deed-detail-trade-deed"[^>]*>/)?.[0];
    assert.ok(button);
    assert.equal(button.includes(' disabled '), !enabled);
    assert.match(button, /aria-describedby="deed-detail-trade-deed-note"/);
    assert.ok(markup.includes('<span class="t-label">SELL DEED</span>'));
    assert.ok(markup.includes(`id="deed-detail-trade-deed-note">${htmlNote}</p>`));
  }
});
