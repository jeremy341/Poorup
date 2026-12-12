import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

let query=()=>null;
globalThis.window={ matchMedia:()=>({matches:false}) };
globalThis.document={ querySelector:selector=>query(selector),querySelectorAll:()=>[] };
globalThis.localStorage={getItem:()=>null};
globalThis.sessionStorage={getItem:()=>null};
const paths=[fileURLToPath(new URL('../../public', import.meta.url))];
if (process.env.POORUP_CHAT_DOCK_BASELINE) paths.push(resolve(process.env.POORUP_CHAT_DOCK_BASELINE,'public'));
const url=(dir,file)=>pathToFileURL(resolve(dir,file)).href;
const stateAt=async dir=>(await import(url(dir,'clientState.js'))).state;

function dockNodes() {
  const attrs=new Map(), listeners=[], classes=new Set(), focus=[];
  const nodes={
    '.chat-panel':{classList:{toggle:(key,flag)=>flag ? classes.add(key) : classes.delete(key)}},
    '#chat-toggle':{setAttribute:(key,value)=>attrs.set(key,value),addEventListener:(event,fn)=>listeners.push([event,fn])},
    '#chat-unread':{hidden:true,textContent:'0',get firstChild(){return {nodeType:3,data:this.textContent};}},
    '#chat-input':{focus:opts=>focus.push(opts)},
  };
  query=selector=>nodes[selector]??null;
  return {attrs,listeners,classes,focus,badge:nodes['#chat-unread'],click:()=>listeners.filter(([event])=>event==='click').forEach(([,fn])=>fn())};
}

test('closed dock counts new rows once, caps only its visual badge and starts fresh in a different room',async()=>{
  for (const dir of paths) {
    const state=await stateAt(dir), dom=dockNodes();
    const writes=[];
    globalThis.sessionStorage={getItem:()=>null,setItem:(key,value)=>writes.push([key,value])};
    const {renderChatDock}=await import(`${url(dir,'clientChatDock.js')}?scope=closed`);
    state.roomCode='FIXTURE-A'; state.messages=[{text:'Already present'}];
    renderChatDock();
    assert.equal(dom.badge.hidden,true);
    state.messages.push(...Array.from({length:11},(_,i)=>({text:`New ${i}`})));
    renderChatDock();
    assert.equal(dom.badge.hidden,false);
    assert.equal(dom.badge.textContent,'9+');
    assert.equal(dom.attrs.get('aria-label'),'Parlor chat, 11 unread');
    assert.equal(dom.attrs.get('aria-expanded'),'false');
    assert.ok(dom.classes.has('is-collapsed'));
    renderChatDock();
    assert.equal(dom.listeners.length,1);
    dom.click();
    assert.equal(dom.attrs.get('aria-expanded'),'true');
    assert.equal(dom.attrs.get('aria-label'),'Parlor chat');
    assert.deepEqual(dom.focus,[{preventScroll:true}]);
    assert.equal(dom.badge.hidden,true);
    dom.click();
    state.messages.push({text:'Last row'});
    renderChatDock();
    assert.equal(dom.badge.textContent,'1');
    state.roomCode='FIXTURE-B'; state.messages=[{text:'A different room'}];
    renderChatDock();
    assert.equal(dom.badge.hidden,true);
    assert.equal(dom.attrs.get('aria-label'),'Parlor chat');
    assert.deepEqual(writes,[['poorup.chatOpen','1'],['poorup.chatOpen','0']]);
  }
});

test('tab-scoped storage can start open; blocked reads or writes leave a usable keyboard toggle',async()=>{
  for (const dir of paths) {
    const state=await stateAt(dir);
    state.roomCode='STORAGE'; state.messages=[];
    for (const stored of [true,false]) {
      globalThis.sessionStorage={
        getItem(key) { assert.equal(key,'poorup.chatOpen'); if (stored) return '1'; throw Error('fixture storage disabled'); },
        setItem() { throw Error('fixture storage disabled'); },
      };
      const {renderChatDock}=await import(`${url(dir,'clientChatDock.js')}?scope=storage-${stored}`);
      const dom=dockNodes();
      renderChatDock();
      assert.equal(dom.attrs.get('aria-expanded'),String(stored));
      assert.deepEqual(dom.focus,[],'restoring an open preference does not steal focus');
      dom.click();
      assert.equal(dom.attrs.get('aria-expanded'),String(!stored));
      assert.equal(dom.focus.length,stored ? 0 : 1);
    }
  }
});

test('surface fallback and deferred focus respect a live input; rows and return bar retain public copy only',async()=>{
  for (const dir of paths) {
    const {surfaceCard,focusSocialPage,focusRankingsPage,socialFriendRowView,socialPlayerRowHTML,tableReturnBarHTML}
      =await import(url(dir,'clientSharedSurfaceBits.js'));
    const state=await stateAt(dir), frames=[], calls=[];
    const destinationView={id:'visible-page'};
    const target=name=>({
      closest:selector=>selector==='.view:not(.is-hidden)'?destinationView:null,
      focus:options=>calls.push([name,options]),
    });
    const gate=target('gate'), feed=target('social feed'), rankings=target('rankings');
    const fallback={id:'fallback'};
    globalThis.requestAnimationFrame=fn=>frames.push(fn);
    globalThis.document.body={};
    query=selector=>({'#fallback':fallback,'#social-page-content [data-social-guest-gate]':gate,
      '#social-page-content .social-feed':feed,'#rankings-page-content [data-ranking-stage]':rankings}[selector]??null);
    assert.equal(surfaceCard('#missing','#fallback'),fallback);
    globalThis.document.activeElement={closest:()=>({classList:{contains:()=>false}})};
    focusSocialPage(); focusRankingsPage();
    assert.equal(frames.length,0);
    globalThis.document.activeElement=globalThis.document.body;
    focusSocialPage();
    frames.shift()();
    globalThis.document.activeElement={closest:()=>({classList:{contains:key=>key==='is-hidden'}})};
    focusRankingsPage();
    frames.shift()();
    assert.deepEqual(calls,[['gate',{preventScroll:true}],['rankings',{preventScroll:true}]]);
    const player={id:'friend-3',name:'QUILL & CO',username:'quill',mutualFriends:'3',color:'#286ea1',
      avatarGrid:[['#286ea1']],cash:900,loans:['NOT PUBLIC']};
    assert.equal(socialFriendRowView(player).line,'@quill · 3 MUTUAL');
    assert.notEqual(socialFriendRowView(player).face.grid,player.avatarGrid);
    const markup=socialPlayerRowHTML(player,'REVISIT');
    assert.match(markup,/QUILL &amp; CO[\s\S]*@quill · 3 MUTUAL[\s\S]*data-social-player="friend-3"[\s\S]*REVISIT/);
    assert.doesNotMatch(markup,/900|NOT PUBLIC/);
    state.roomCode='ROOM<&';
    assert.match(tableReturnBarHTML('rankings-close','Rankings'),/id="rankings-close"[\s\S]*Closes Rankings; your seat and the game keep running[\s\S]*ROOM ROOM&lt;&amp;/);
    assert.equal(socialPlayerRowHTML(null),'');
  }
});
