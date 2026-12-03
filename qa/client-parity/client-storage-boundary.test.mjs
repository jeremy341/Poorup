import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

globalThis.window={ matchMedia:()=>({ matches:false }),location:{ pathname:'/' } };
globalThis.document={ querySelector:()=>null,querySelectorAll:()=>[] };
const moduleUrl=new URL('../../public/clientSanitize.js',import.meta.url);
const sanitize=await import(moduleUrl);
const profileKey='poorup.profile.v1', libraryKey='poorup.profiles.v1', choiceKey='poorup.active-design.v1';
const aliasKey='poorup.guest.alias.v1', soundKey='poorup.sound.enabled.v1', musicKey='poorup.music.enabled.v1';
const storage=(fields={})=>{
  const values=new Map(Object.entries(fields)), calls=[];
  globalThis.localStorage={
    get length(){return values.size;},key:index=>[...values.keys()][index] ?? null,getItem:key=>values.get(key) ?? null,
    setItem:(key,value)=>{calls.push(['write',key]);values.set(key,String(value));},
    removeItem:key=>{calls.push(['remove',key]);values.delete(key);},
  };
  return { values,calls,port:localStorage };
};

test('a corrupt library falls back to one legacy profile, preserves safe ink, pads cells and migrates once',()=>{
  const io=storage({
    [libraryKey]:'{', [choiceKey]:'20',
    [profileKey]:JSON.stringify({ id:'old-name',name:'silt rook',color:'#286ea1',avatarGrid:[['#ABCDEF','unknown pigment'],['#375a48']] }),
  });
  const [look]=sanitize.loadProfiles();
  assert.match(look.id,/^pf_[a-z0-9]{1,24}$/);
  assert.equal(look.designName,'SILT ROOK');
  assert.equal(look.color,'#286ea1');
  assert.equal(look.avatarGrid.length,8);
  assert(look.avatarGrid.every(row=>row.length===8));
  assert.deepEqual(look.avatarGrid[0].slice(0,3),['#ABCDEF',null,null]);
  assert.equal(sanitize.loadActiveDesignId([look]),look.id);
  assert.equal(sanitize.hasSavedActiveDesign([look]),false);
  assert.deepEqual(io.calls,[['write',libraryKey],['remove',profileKey]]);
  assert.equal(sanitize.loadProfiles()[0].id,look.id);
  sanitize.saveActiveDesignId(look.id);
  assert.equal(sanitize.hasSavedActiveDesign([look]),true);
  assert.equal(sanitize.loadActiveDesignId([look]),look.id);
  sanitize.saveActiveDesignId(3);
  assert.equal(sanitize.loadActiveDesignId([look]),3);
  assert.equal(sanitize.sanitizeProfile({ color:'blue',avatarGrid:[[]] }),null);
  assert.equal(sanitize.sanitizeProfile({ color:'#286ea1',avatarGrid:[false] }),null);
});

test('missing or unavailable preference storage still leaves guest defaults and does not throw',()=>{
  const io=storage({ [aliasKey]:'  BriaR  ',[musicKey]:'yes',[soundKey]:'1' });
  assert.equal(sanitize.loadGuestAlias(),'BRIAR');
  assert.equal(sanitize.loadSoundPreference(),true);
  assert.equal(sanitize.loadMusicPreference(),false);
  assert.equal(sanitize.saveGuestAlias('  a longer guest name  '),'A LONGER GUE');
  sanitize.saveMusicPreference(true);
  sanitize.saveSoundPreference(false);
  assert.equal(io.values.get(soundKey),'0');
  assert.equal(io.values.get(musicKey),'1');
  sanitize.saveGuestAlias(' ');
  assert.equal(io.values.has(aliasKey),false);
  globalThis.localStorage={
    getItem(){throw Error('Storage disabled');},setItem(){throw Error('Storage disabled');},
    removeItem(){throw Error('Storage disabled');},
  };
  assert.deepEqual(sanitize.loadProfiles(),[]);
  assert.equal(sanitize.loadGuestAlias(),'');
  assert.equal(sanitize.loadSoundPreference(),false);
  assert.equal(sanitize.loadMusicPreference(),false);
  assert.equal(sanitize.hasSavedActiveDesign(),false);
  assert.equal(sanitize.loadAccountSession(),null);
  assert.doesNotThrow(()=>sanitize.saveActiveDesignId(1));
  assert.doesNotThrow(()=>sanitize.saveSoundPreference(true));
});

test('cached account views bound histories, normalize copied fields, and never persist bearer/logout data',()=>{
  const { ACCOUNT_SESSION_KEY:key }=sanitize;
  const account={
    id:'synthetic-local',username:'oak',displayName:'x'.repeat(17)+'🦉'+'z',createdAt:'2026-01-03T08:20:00-03:00',
    color:'#286ea1',avatarGrid:[['#ABCDEF','unknown']],stats:{ gamesPlayed:'5',wins:null },
    history:Array.from({ length:51 },()=>({ playedAt:1,endingCash:-2,properties:'7',result:'WIN' })),
    matchHistory:Array.from({ length:52 },(_,i)=>({ match:i })),achievements:Array.from({ length:101 },(_,i)=>({ id:'badge-'+i })),
    privacy:{ history:'private',achievements:'public',friendRequests:'nobody',roomInvites:'nobody' },
  };
  const io=storage({ [key]:JSON.stringify({ sessionToken:'test bearer only',logoutToken:'test logout only',account }) });
  const { account:clean,sessionToken }=sanitize.loadAccountSession();
  assert.equal(sessionToken,'');
  assert.equal([...clean.displayName].length,18);
  assert(clean.displayName.endsWith('🦉'));
  assert.equal(clean.createdAt,'2026-01-03T11:20:00.000Z');
  assert.deepEqual(clean.avatarGrid,[['#abcdef',null]]);
  assert.equal(clean.stats.gamesPlayed,5);
  assert.equal(clean.stats.wins,0);
  assert.deepEqual(clean.history[0],{ playedAt:null,result:'WIN',won:true,endingCash:0,properties:7 });
  assert.deepEqual([clean.history.length,clean.matchHistory.length,clean.achievements.length],[50,50,100]);
  assert.deepEqual(clean.privacy,{ history:'private',achievements:'friends',friendRequests:'nobody',roomInvites:'nobody' });
  assert.deepEqual(Object.keys(JSON.parse(io.values.get(key))),['account']);
  assert.equal(sanitize.sanitizeAccountSession({ sessionToken:23,account }),null);
  assert.equal(sanitize.sanitizeAccountSession({ account:{ ...account,username:23 } }),null);
});

test('cleanup skips non-owned storage and continues after one record cannot be removed',()=>{
  const io=storage({ 'other.pref':'unchanged','poorup.keep-on-error':'x','poorup.lower':'y','poorup-client-id':'tab','poorup.upper':'z' });
  const clear=io.port.removeItem;
  io.port.removeItem=key=>{if(key==='poorup.keep-on-error')throw Error('blocked'); clear(key);};
  assert.deepEqual(sanitize.clearLocalPlayerData(io.port),['poorup.upper','poorup.lower']);
  assert.deepEqual([...io.values.keys()],['other.pref','poorup.keep-on-error','poorup-client-id']);
});

test('the checked boundary emits the unchanged runtime URL and is consumed by the checked singleton',()=>{
  const source=readFileSync(new URL('../../client-entry/clientSanitize.ts',import.meta.url),'utf8');
  assert.doesNotMatch(source,/@ts-(?:ignore|nocheck)\b|\bas any\b/);
  assert.match(readFileSync(moduleUrl,'utf8'),/^\/\/ Generated from client-entry\/clientSanitize\.ts/);
  assert.match(readFileSync(new URL('../../client-entry/clientState.ts',import.meta.url),'utf8'),/from "\.\/clientSanitize\.js"/);
});
