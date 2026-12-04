import { test } from 'node:test';
import assert from 'node:assert/strict';

test('contact sound obeys mute; only an opted-in, successful contact replaces the legacy completion thud', async () => {
  const tones = [];
  let phase = 'running';
  class TestAudioContext {
    currentTime = 0;
    destination = {};
    get state() { return phase; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
    createOscillator() {
      return { frequency: {}, connect: gain => gain, start() { tones.push(this.frequency.value); }, stop() {} };
    }
  }
  globalThis.window = { AudioContext: TestAudioContext };
  const [{ state }, { playSound, playDiceContact, registerDiceCompletionSoundPolicy }] = await Promise.all([
    import('../../public/clientState.js'), import('../../public/clientSfx.js'),
  ]);
  const impact = { die: 0, contact: 1, gain: .93 };
  const wasMuted = !state.sound;
  try {
    state.sound = false;
    assert.equal(playDiceContact(impact), false);
    playSound('thud');
    assert.deepEqual(tones, []);
    state.sound = true;
    playSound('thud');
    assert.deepEqual(tones.splice(0), [110], 'unchanged default audio');
    let played = false;
    const restore = registerDiceCompletionSoundPolicy(() => played);
    try {
      playSound('rattle');
      assert.deepEqual(tones.splice(0), [300, 240, 330, 260], 'release rattle is separate from contacts');
      played = playDiceContact(impact);
      assert.equal(played, true);
      playSound('thud');
      assert.deepEqual(tones.splice(0), [108], 'one physical impact, no doubled synthesized thud');
      phase = 'suspended';
      played = playDiceContact(impact);
      assert.equal(played, false);
      playSound('thud');
      assert.deepEqual(tones.splice(0), [110], 'blocked contact preserves the legacy cue');
      phase = 'running';
      played = false;
      playSound('thud');
      assert.deepEqual(tones.splice(0), [110], 'no WebGL contact / lazy load / reduced motion preserves the legacy cue');
    } finally { restore(); }
    const removeFailedPolicy = registerDiceCompletionSoundPolicy(() => { throw new Error('test'); });
    playSound('thud');
    removeFailedPolicy();
    assert.deepEqual(tones.splice(0), [110], 'policy failures retain the legacy cue');
    playSound('thud');
    assert.deepEqual(tones, [110], 'unmount restores existing defaults');
  } finally { delete globalThis.window; state.sound = !wasMuted; }
});
