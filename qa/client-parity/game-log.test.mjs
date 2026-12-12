import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const rows=[];
let onLogPaint;
const elements={
  '#board-feed-lines':{},'#board-feed':{hidden:true},'#drawer-body':{scrollTop:0,scrollHeight:900,clientHeight:100},
};
globalThis.document={querySelector:s=>elements[s]??null};
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.window={matchMedia:()=>({matches:false})};
const {state}=await import('../../public/clientState.js');
const {logLineHTML,logLineTokens,renderBoardFeed}=await import('../../public/clientBoardFeed.js');
const {renderLogDrawer}=await import('../../public/clientLogDrawer.js');
const {installClientRenderers}=await import('../../public/clientRenderer.js');
const {syncLog,syncRoom}=await import('../../public/clientStateSync.js');
const {esc}=await import('../../public/clientDom.js');
const path=process.env.POORUP_GAME_LOG_BASELINE;
const {logLineHTML:legacy}=path
  ? await import(pathToFileURL(resolve(path,'public/clientBoardFeed.js')).href)
  : {logLineHTML:line=>esc(line).replace(/(&#?\w+;)|(\$?\d[\d,.]*\d|\$?\d)/g,(m,entity)=>entity?m:'<span class="log-num">'+m+'</span>')};
installClientRenderers({gameLog:(node,model)=>{ rows.push({node,model}); onLogPaint?.(node); }});

test('plain text tokenization produces the original weight/escaping for balances, apostrophes, punctuation and Unicode',()=>{
  let seed=762381;
  const alphabet=[...'0123456789.$,+- ABC & < > " ; # É ü • 零'];
  const corpus=[null,undefined,5,'STATE 03','BAKER\'s seat gained $1,902.55 on round 9.',
    'Literal &amp; and &#39; visible · €12.50 (+$18).','£1,059.33 02 3.4 ..6.','Empty line follows:','','中文 $88'];
  for(let i=0;i<1500;i++){
    let line='';
    for(let n=0;n<i%59;n++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;line+=alphabet[seed%alphabet.length];}
    corpus.push(line);
  }
  for(const sample of corpus) {
    assert.equal(logLineHTML(sample),legacy(sample));
    assert.equal(logLineTokens(sample).map(t=>t.value).join(''),String(sample));
  }
});

test('log order and visibility come from the room and neither renderer collects another room notice',()=>{
  state.activityRoomCode='ROOM-A';
  state.activityNotices=[{timestamp:90,text:'Notice is newer'},{timestamp:50,text:'Notice tied at 50'}];
  syncLog({feed:[{timestamp:25,text:'Old $25'},{timestamp:50,text:'First tied'},{timestamp:50,text:'Second tied'}]});
  renderBoardFeed();renderLogDrawer();
  assert.equal(rows.at(-2).node,elements['#board-feed-lines']);
  assert.equal(rows.at(-1).node,elements['#drawer-body']);
  assert.equal(rows.at(-2).model.placement,'board');
  assert.equal(rows.at(-1).model.placement,'drawer');
  assert.deepEqual(rows.at(-1).model.rows.map(row=>row.tokens.map(t=>t.value).join('')),[
    'Notice is newer','First tied','Second tied','Notice tied at 50','Old $25',
  ]);
  assert.deepEqual(rows.at(-1).model.rows.map(row=>row.ordinal),['05','04','03','02','01']);
  assert.equal(elements['#board-feed'].hidden,false);
  const old=rows.length;
  renderBoardFeed();
  assert.equal(rows.length,old,'identical board render does not replace the board list');

  syncRoom({roomCode:'ROOM-B'});
  syncLog({feed:['New room starts']});
  renderBoardFeed();renderLogDrawer();
  assert.deepEqual(rows.at(-1).model.rows.flatMap(row=>row.tokens.map(t=>t.value)),['New room starts']);
  assert.deepEqual(state.activityNotices,[]);
  syncLog();
  renderBoardFeed();renderLogDrawer();
  assert.equal(elements['#board-feed'].hidden,true);
  assert.deepEqual(rows.at(-1).model.rows,[]);
});

test('drawer keeps full supplied feed while board retains exactly its existing 40-row visual limit',()=>{
  state.log=Array.from({length:62},(_,i)=>'ROW '+i);
  renderBoardFeed();renderLogDrawer();
  assert.equal(rows.at(-2).model.rows.length,40);
  assert.equal(rows.at(-1).model.rows.length,62);
  assert.equal(rows.at(-1).model.rows.at(-1).ordinal,'01');
});

test('drawer keeps the reading offset on a changed snapshot and announces only away from the bottom',()=>{
  const drawerBody=elements['#drawer-body'];
  const attributes=new Map();
  const statuses=[];
  const footer={
    querySelector:selector=>selector==='[data-log-new-status]' ? statuses[0]??null : null,
    appendChild:node=>statuses.push(node),
  };
  const setup={
    '#log-drawer':{querySelector:selector=>selector==='.log-drawer-foot' ? footer : null},
    '#drawer-count':{setAttribute:(key,value)=>attributes.set(key,value)},
  };
  Object.assign(elements,setup);
  document.createElement=()=>({dataset:{},setAttribute(){}});
  try {
    state.log=['RECEIPT 13'];
    drawerBody.scrollTop=137;
    renderLogDrawer();
    state.log=['RECEIPT 14','RECEIPT 13'];
    renderLogDrawer();
    assert.equal(drawerBody.scrollTop,137);
    assert.equal(statuses.length,1);
    assert.equal(statuses[0].textContent,'NEW ENTRIES AVAILABLE');
    assert.equal(elements['#drawer-count'].textContent,'2 ENTRIES');
    assert.equal(attributes.get('aria-live'),'polite');
    renderLogDrawer();
    assert.equal(statuses[0].textContent,'');

    drawerBody.scrollTop=drawerBody.scrollHeight-drawerBody.clientHeight-4;
    state.log=['RECEIPT 15',...state.log];
    renderLogDrawer();
    // The browser clamps this write to its maximum valid scroll position.
    assert.equal(drawerBody.scrollTop,drawerBody.scrollHeight);
    assert.equal(statuses[0].textContent,'');
  } finally {
    for (const key of Object.keys(setup)) delete elements[key];
    delete document.createElement;
  }
});


test('drawer measures the old viewport, clamps against the new height and then updates one live region',async()=>{
  const {renderLogDrawer:render}=await import('../../public/clientLogDrawer.js?scroll-regression');
  const events=[];
  const statuses=[];
  const body=elements['#drawer-body'];
  const previous={...body};
  const footer={
    querySelector:()=>statuses[0]??null,
    appendChild:element=>{ statuses.push(element); events.push(['append-status']); },
  };
  elements['#log-drawer']={querySelector:()=>footer};
  elements['#drawer-count']={
    set textContent(value) { events.push(['count',value,body.scrollTop]); },
    setAttribute:(key,value)=>events.push(['count-attr',key,value]),
  };
  document.createElement=()=>({
    dataset:{},
    setAttribute:(key,value)=>events.push(['status-attr',key,value]),
    set textContent(value) { events.push(['status-text',value]); },
  });
  onLogPaint=()=>{
    events.push(['rows',body.scrollTop]);
    if (state.log.length===2) body.scrollHeight=105;
  };
  try {
    Object.assign(body,{scrollTop:125,scrollHeight:900,clientHeight:100});
    state.log=[];
    render();
    state.log=['First entry'];
    render();
    assert.deepEqual(events.filter(event=>event[0]==='status-text'),[['status-text',''],['status-text','']]);
    assert.equal(statuses.length,1);
    assert.equal(statuses[0].dataset.logNewStatus,'true');
    assert.deepEqual(events.filter(event=>event[0]==='status-attr'),[
      ['status-attr','aria-live','polite'],['status-attr','aria-atomic','true'],
    ]);

    events.length=0;
    state.log=['Second entry','First entry'];
    render();
    assert.deepEqual(events,[
      ['rows',125],['count','2 ENTRIES',105],['count-attr','aria-live','polite'],['status-text','NEW ENTRIES AVAILABLE'],
    ]);
    assert.equal(statuses.length,1);
  } finally {
    onLogPaint=undefined;
    Object.assign(body,previous);
    delete elements['#log-drawer'];
    delete elements['#drawer-count'];
    delete document.createElement;
  }
});
