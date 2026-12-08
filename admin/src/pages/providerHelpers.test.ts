import { describe, expect, it } from 'vitest';
import { profileBody, blockReason } from './providerHelpers';

describe('provider safeguards', () => {
  it('omits a blank replacement key', () => {
    expect(profileBody({ label: 'Local', baseUrl: 'https://example.test', model: 'model', protocol: 'auto', timeoutMs: '4000', maxDecisionsPerGame: '240', apiKey: '  ' })).not.toHaveProperty('apiKey');
  });
  it('requires a successful test and protects active profiles', () => {
    const profile = { id: 'one', label: 'One', baseUrl: '', model: '', protocol: 'auto' as const, timeoutMs: 4000, maxDecisionsPerGame: 240 };
    expect(blockReason('activate', profile, null)).toMatch(/test/i);
    expect(blockReason('delete', profile, 'one')).toMatch(/active/i);
  });
});
