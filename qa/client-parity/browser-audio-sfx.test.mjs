import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';

let status = null;
globalThis.window = { matchMedia: () => ({ matches:false }) };
globalThis.document = { querySelector: selector => selector === '#music-status' ? status : null };
globalThis.localStorage = { getItem: () => null };
globalThis.sessionStorage = { getItem: () => null };
const paths = [fileURLToPath(new URL('../../public', import.meta.url))];
if (process.env.POORUP_AUDIO_BASELINE) paths.push(resolve(process.env.POORUP_AUDIO_BASELINE,'public'));

// Frequency, length, level and onset delay for each existing cue.
const cues = {
  die:[[220,.05,.03]],
  rattle:[[300,.03,.02],[240,.03,.02,.05],[330,.03,.02,.1],[260,.03,.02,.15]],
  thud:[[110,.09,.045]], cash:[[660,.06,.03],[880,.07,.03,.06]],
  spend:[[880,.06,.03],[520,.08,.03,.06]], house:[[140,.08,.04]],
  auction:[[520,.12,.03],[390,.14,.03,.12]], bid:[[720,.05,.025]],
  trade:[[520,.08,.03],[780,.1,.03,.09]], step:[[180,.03,.02]],
};

async function open(dir, name) {
  const url = file => pathToFileURL(resolve(dir,file)).href;
  const {state} = await import(url('clientState.js'));
  return {state,fx: await import(`${url('clientSfx.js')}?fixture=${name}`)};
}

function webAudio({legacy=false,supported=true}={}) {
  const fixture = { state:'running', rejected:false, creates:0, fallback:0, resumes:0, tones:[], writes:[] };
  const output = {};
  class Context {
    currentTime = 27.5;
    destination = output;
    constructor() {fixture.creates++;}
    get state() {return fixture.state;}
    resume() {
      fixture.resumes++;
      if (fixture.rejected) return Promise.reject(Error('synthetic autoplay denial'));
      fixture.state = 'running';
      return Promise.resolve();
    }
    createGain() {
      const amp=[];
      return { amp, gain:{
        setValueAtTime(value,when) { amp.push([value,when]); },
        exponentialRampToValueAtTime(value,when) { amp.push([value,when]); },
      }, connect(destination) { assert.equal(destination,output); return destination; } };
    }
    createOscillator() {
      let gain;
      let scheduled;
      return {
        frequency:{},
        connect(node) { gain = node; return node; },
        start(at) {
          scheduled={freq:this.frequency.value,type:this.type,start:at,amp:gain.amp};
          fixture.tones.push(scheduled);
        },
        stop(at) { scheduled.stop=at; },
      };
    }
  }
  class WebkitContext extends Context {
    constructor() { super(); fixture.fallback++; }
  }
  const api = supported ? { ...(legacy ? {} : {AudioContext:Context}), webkitAudioContext:WebkitContext } : {};
  globalThis.window = {matchMedia:()=>({matches:false}),...api};
  let message='';
  status = {
    get textContent() {return message;},
    set textContent(value) {message=value; fixture.writes.push(value);},
  };
  return fixture;
}
function expected(notes) {
  return notes.map(([freq,dur,vol,when=0])=>{
    const start=27.5+when;
    const stop=start+dur;
    return {freq,type:'square',start,stop,amp:[[vol,start],[.0001,stop]]};
  });
}

test('all ten cues reuse a lazy native-compatible context and preserve their exact envelope and timing',async()=>{
  for (const dir of paths) {
    const {state,fx}=await open(dir,'schedule');
    const audio=webAudio();
    state.sound=false;
    fx.resumeSuspendedAudioContext();
    Object.keys(cues).forEach(fx.playSound);
    assert.equal(fx.playDiceContact({die:0,contact:1,gain:.5}),false);
    assert.equal(audio.creates,0);
    state.sound=true;
    for (const [cue,notes] of Object.entries(cues)) {
      fx.playSound(cue);
      assert.deepEqual(audio.tones.splice(0),expected(notes),cue);
    }
    fx.playSound('not-a-cue');
    assert.deepEqual(audio.tones,[]);
    assert.equal(audio.creates,1);
    assert.equal(audio.fallback,0);
    assert.equal(audio.resumes,0);
  }
});

test('dice-preview contacts alone qualify for thud replacement; stale or failed policies do not suppress it',async()=>{
  for (const dir of paths) {
    const {state,fx}=await open(dir,'preview');
    const audio=webAudio({legacy:true});
    state.sound=true;
    for (const value of [undefined,{}, {die:2,contact:1,gain:2},{die:0,contact:0,gain:.5},
      {die:0,contact:1,gain:'1'}, {die:0,contact:1,gain:Infinity},{die:0,contact:1,gain:0}]) {
      assert.equal(fx.playDiceContact(value),false);
    }
    assert.equal(audio.creates,0);
    assert.equal(fx.playDiceContact({die:1,contact:2,gain:2}),true);
    assert.equal(fx.playDiceContact({die:0,contact:3,gain:.5}),true);
    assert.deepEqual(audio.tones.splice(0),expected([[170,.027,.039],[188,.027,.0195]]));
    assert.equal(audio.fallback,1);
    const oldStop=fx.registerDiceCompletionSoundPolicy(()=>false);
    const currentStop=fx.registerDiceCompletionSoundPolicy(()=>true);
    oldStop();
    fx.registerDiceCompletionSoundPolicy('invalid')();
    fx.playSound('thud');
    fx.playSound('rattle');
    assert.deepEqual(audio.tones.splice(0),expected(cues.rattle));
    currentStop();
    const failedStop=fx.registerDiceCompletionSoundPolicy(()=>{throw Error('preview unavailable');});
    fx.playSound('thud');
    failedStop();
    fx.playSound('thud');
    assert.deepEqual(audio.tones.splice(0),expected([...cues.thud,...cues.thud]));
  }
});

test('blocked synthesis is safe, suspended preview does not report a contact, and the gesture retries the same context', async()=>{
  for (const dir of paths) {
    const {state,fx}=await open(dir,'blocked');
    state.sound=true;
    const unavailable=webAudio({supported:false});
    assert.equal(fx.playDiceContact({die:0,contact:1,gain:1}),false);
    fx.playSound('thud');
    assert.deepEqual(unavailable.tones,[]);
    const audio=webAudio();
    audio.state='suspended';
    audio.rejected=true;
    assert.equal(fx.playDiceContact({die:0,contact:1,gain:1}),false);
    fx.playSound('thud');
    fx.resumeSuspendedAudioContext();
    await Promise.resolve();
    assert.deepEqual(audio.tones.splice(0),expected(cues.thud));
    assert.deepEqual(audio.writes,['Sound is blocked. Activate a control to retry.']);
    assert.equal(audio.resumes,3);
    audio.rejected=false;
    state.sound=false;
    fx.resumeSuspendedAudioContext();
    assert.equal(audio.state,'running');
    assert.equal(audio.resumes,4);
    assert.equal(audio.creates,1);
    assert.deepEqual(audio.tones,[]);
  }
});
