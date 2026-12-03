import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const url = new URL('../../public/clientState.js',import.meta.url);
const sessions = [
  'poorup-client-id','poorup.profiles.v1','poorup.active-design.v1','poorup.guest.alias.v1',
  'poorup.account.session.v1','poorup.sound.enabled.v1','poorup.music.enabled.v1','poorup.achievements.v1',
];
const [clientIdKey, profilesKey, designKey, aliasKey, accountKey, soundKey, musicKey] = sessions;
globalThis.window={ matchMedia:()=>({ matches:false }),location:{ pathname:'/' } };
globalThis.document={ querySelector:()=>null,querySelectorAll:()=>[] };

function stored(values) {
  const valuesByKey=new Map(Object.entries(values));
  return { valuesByKey,getItem:key=>valuesByKey.get(key) ?? null,
    setItem:(key,value)=>valuesByKey.set(key,value),removeItem:key=>valuesByKey.delete(key) };
}
async function load(label,localValues={},sessionValues={}) {
  globalThis.localStorage=stored(localValues);
  globalThis.sessionStorage=stored(sessionValues);
  const target=new URL(url);
  target.searchParams.set('fixture',label);
  const module=await import(target.href);
  assert.equal((await import(target.href)).state,module.state);
  return { ...module,local:localStorage.valuesByKey,session:sessionStorage.valuesByKey };
}
const design = (id,name,color,paint) => ({
  id,designName:name,color,avatarGrid:Array.from({ length:8 },(_,y)=>Array.from({ length:8 },(_,x)=>x===0&&y===0?paint:null)),
});

test('one singleton exports the original default values and seeds only the existing per-tab key', async()=>{
  const q=await load('empty');
  assert.match(q.state.clientId,/^client-\d+-/);
  assert.equal(q.session.get(clientIdKey),q.state.clientId);
  assert.equal(q.state.phase,'home');
  assert.equal(q.state.roomVisibility,'private');
  assert.equal(q.state.boardVariant,'standard-40');
  assert.equal('connectionStatus' in q.state,false,'the socket introduces this field, not the initializer');
  assert.deepEqual(q.state.players.map(p=>[p.name,p.cash,p.bot || false,p.online]),[
    ['MARLOWE',1500,false,true],['VESPER',1420,true,true],['SOLOMON',1680,true,true],['JUNIPER',980,true,false],
  ]);
  assert.deepEqual(q.state.dice,[3,5]);
  assert.equal(q.state.settings.startingCash,1500);
  assert.equal(q.state.settings.maxPlayers,4);
  assert.equal(q.state.settings.auction,true);
  assert.equal(q.state.settings.bots,0);
  assert.deepEqual([...q.state.tradeMyDeeds],[]);
  assert.equal(q.state.music,false);
  assert.equal(q.state.sound,false);
});

test('saved face and account display name use existing boot precedence without storing a bearer', async()=>{
  const face=design('pf_elk','ELK SHAPE','#286ea1','#ffffff');
  const account={ id:'fixture-local',username:'oak',displayName:'OAK VIEW' };
  const q=await load('returning',{
    [profilesKey]:JSON.stringify([face]),[designKey]:face.id,[aliasKey]:'GUEST NAME',
    [accountKey]:JSON.stringify({ sessionToken:'synthetic-old-token',account }),[soundKey]:'1',[musicKey]:'1',
  },{ [clientIdKey]:'client-same-tab' });
  assert.equal(q.state.clientId,'client-same-tab');
  assert.equal(q.state.account.sessionToken,'');
  assert.equal(Object.hasOwn(JSON.parse(q.local.get(accountKey)),'sessionToken'),false);
  assert.equal(q.state.alias,'OAK VIEW');
  assert.equal(q.state.appearance,face.id);
  assert.equal(q.state.players[0].avatarGrid[0][0],'#ffffff');
  assert.equal(q.state.players[0].color,'#286ea1');
  assert.equal(q.state.players[1].name,'MARLOWE');
  assert.equal(q.state.players[2].name,'VESPER','custom color with its own face does not reserve the plain preset');
  assert(q.state.sound && q.state.music);
});

test('profile helpers update and cap the library; deleting the active override falls back and retains global identity', async()=>{
  const q=await load('designs');
  const address=q.state;
  const first=design('pf_first','FIRST','#d74438','#ffffff');
  const next=design('pf_next','NEXT','#35a653','#d74438');
  assert.equal(q.upsertProfile({ color:'unusable' }),null);
  for (const profile of [first,next,design('pf_third','THIRD','#286ea1','#01070a'),design('pf_fourth','FOURTH','#d9a62f','#000000')]) {
    assert.equal(q.upsertProfile(profile).id,profile.id);
  }
  assert.equal(q.upsertProfile(design('pf_over','OVER','#ffffff','#000000')),'limit');
  assert.equal(q.upsertProfile({ ...next,designName:'NEW NAME' }).designName,'NEW NAME');
  q.state.appearance=next.id;
  q.state.tableAppearanceOverride=next.id;
  const self=q.state.players[0], untouched=q.state.players[1];
  q.syncLocalAppearance();
  assert.equal(self.color,next.color);
  assert.equal(untouched.color,'#286ea1');
  q.deleteProfile(next.id);
  assert.equal(q.state,address);
  assert.equal(q.state.appearance,first.id);
  assert.equal(q.state.tableAppearanceOverride,null);
  assert.equal(q.local.get(designKey),first.id);
  assert.deepEqual(JSON.parse(q.local.get(profilesKey)).map(p=>p.id),[first.id,'pf_third','pf_fourth']);
  q.syncLocalAppearance();
  assert.equal(q.state.players[0],self);
  assert.equal(self.color,first.color);
  assert.equal(self.avatarGrid[0][0],'#ffffff');
  assert.equal(q.getProfileById(next.id),null);
});

test('the checked source owns the browser singleton and main consumes that typed object without a cast', ()=>{
  const browser=readFileSync(url,'utf8');
  const source=readFileSync(new URL('../../client-entry/clientState.ts',import.meta.url),'utf8');
  const main=readFileSync(new URL('../../client-entry/main.ts',import.meta.url),'utf8');
  assert.match(browser,/Generated from client-entry\/clientState\.ts/);
  assert.match(source,/const state: ClientState = \{/);
  assert.doesNotMatch(source,/@ts-(?:ignore|nocheck)\b|\bas any\b/);
  assert.match(main,/\bstate,\s*syncLocalAppearance,\s*\} from "\.\/clientState\.js"/);
  assert.doesNotMatch(main,/browserState as/);
});
