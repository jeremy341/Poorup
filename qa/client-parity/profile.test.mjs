import assert from 'node:assert/strict';
import test from 'node:test';

const assembled={header:null,history:null};
const list={innerHTML:''};
let trendHTML='';
const historyRoot={
  querySelectorAll:()=>[], contains:()=>false,
  querySelector:s=>s==='.profile-history-list'?list:s==='.profile-history-trend'?
    {insertAdjacentHTML:(place,html)=>{assert.equal(place,'beforeend');trendHTML=html;}}:null,
};
const headerRoot={};
globalThis.window={matchMedia:()=>({matches:false})};
globalThis.document={activeElement:null,querySelector:s=>s==='#profile-main > .profile-hero'?headerRoot:s==='#profile-history-content'?historyRoot:null};
globalThis.localStorage={getItem:()=>null,setItem(){}};

const {state}=await import('../../public/clientState.js');
const {renderProfileSummary}=await import('../../public/clientProfileRender.js');
const {installClientRenderers}=await import('../../public/clientRenderer.js');
installClientRenderers({
  profileHeader:(target,view)=>{assert.equal(target,headerRoot);assembled.header=view;},
  profileHistory:(target,view)=>{assert.equal(target,historyRoot);assembled.history=view;list.innerHTML='';trendHTML='';},
});
function sample(k,accountId) {
  return {matchId:'owner-private-'+k,result:k===1?'WIN':'ROUND',completedAt:'2026-01-0'+k+'T01:00:00Z',
    boardVariant:k===1?'metro-52':'standard-40', rulesetOverrides:k===1?[{key:'test',value:true}]:[],
    participants:[{accountId,displayNameAtMatch:'OWN',finalPlacement:k,endingCash:900*k},{accountId:'rival',displayNameAtMatch:'PRIVATE-RIVAL',finalPlacement:3-k}],
  };
}
function fakeAccount() {
  return {account:{id:'OWNER-ID-PRIVATE',username:'owner_qafake',displayName:'Owner QA',createdAt:'2026-01-01T04:00:00Z',
    passwordHash:'LOGIN-PRIVATE', stats:{gamesPlayed:4,wins:2,bankruptcies:1},matchHistory:[sample(1,'OWNER-ID-PRIVATE'),sample(2,'OWNER-ID-PRIVATE')]}};
}

test('guest, signed-in, and computer views assemble without raw account or private match data',()=>{
  state.alias='Test guest';state.account=null;state.profileSubject=null;
  renderProfileSummary();
  assert.equal(assembled.header.name,'TEST GUEST');
  assert.equal(assembled.header.action,'CREATE ACCOUNT');
  assert.equal(assembled.header.stats.joined,'GUEST');
  assert.equal(assembled.history.kind,'empty');
  assert.match(assembled.history.message,/SIGN IN/);
  state.account=fakeAccount();
  renderProfileSummary();
  assert.equal(assembled.header.name,'OWNER QA');
  assert.equal(assembled.header.action,'EDIT ACCOUNT');
  assert.equal(assembled.header.stats.rate,'50%');
  assert.equal(assembled.history.kind,'account');
  assert.equal(assembled.history.count,'2 OF 4 ROUNDS LISTED');
  assert.equal(assembled.history.summary.showTrend,true);
  const own=JSON.stringify(assembled);
  assert.doesNotMatch(own,/OWNER-ID-PRIVATE|LOGIN-PRIVATE|owner-private-|PRIVATE-RIVAL/);
  assert.match(list.innerHTML,/owner-private-1/,'only the unchanged owner controller gets raw details');
  assert.match(trendHTML,/Ending cash across your last 2 recorded rounds/);
  state.profileSubject={name:'HOUSE BOT',difficulty:'steady', gamesPlayed:8,wins:2,
    matches:[{completedAt:'2025-01-10',placement:2,players:4,events:1, privateNote:'BOT-PRIVATE-TEST'}]};
  renderProfileSummary();
  assert.equal(assembled.header.name,'HOUSE BOT');
  assert.equal(assembled.header.isAccount,false);
  assert.equal(assembled.header.stats.joined,'COMPUTER');
  assert.equal(assembled.header.stats.rate,'25%');
  assert.deepEqual(assembled.history.matches,[{date:'2025-01-10',result:'PLACE 2',tone:'g100',description:'4 PLAYERS · 1 EVENTS'}]);
  assert.doesNotMatch(JSON.stringify(assembled),/owner_qafake|owner-private|BOT-PRIVATE-TEST/);
  assert.equal(list.innerHTML,'','old owner detail list was released');
  state.profileSubject=null;state.account=null;
  renderProfileSummary();
  assert.equal(assembled.history.kind,'empty');
  assert.doesNotMatch(JSON.stringify(assembled),/owner_qafake|owner-private/);
});
