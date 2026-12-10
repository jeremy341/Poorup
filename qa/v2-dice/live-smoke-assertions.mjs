import assert from 'node:assert/strict';

const CONTACT_TONES = new Set([108, 121, 157, 170, 188, 201]);

export function assertDiceAudioContract({ hostTones, staticTones, reportedContacts }) {
  const contacts = hostTones.filter(isContactTone);
  assert.equal(contacts.length, reportedContacts, 'Only scheduled physical contacts are reported');
  const landingThuds = hostTones.filter(isLandingThud);
  assert.equal(landingThuds.length, contacts.length === 0 ? 1 : 0,
    'There must be either timely contacts or one legacy landing thud, never both.');
  if (staticTones) {
    assert.deepEqual(staticTones.filter(isLandingThud), [110], 'Unsupported renderer retains one legacy landing thud.');
  }
}

function isContactTone(hz) {
  return CONTACT_TONES.has(hz);
}

function isLandingThud(hz) {
  return hz === 110;
}
