import { describe, expect, it } from 'vitest';
import { formatCount, formatMs, formatNumber, formatSeconds } from './format';

describe('formatSeconds', () => {
  it('rounds before choosing the unit, so 59.5 seconds is one minute rather than "60s"', () => {
    expect(formatSeconds(59.5)).toBe('1m');
    expect(formatSeconds(59.4)).toBe('59s');
    expect(formatSeconds(59.6)).toBe('1m');
  });
  it('moves through minutes, hours and days', () => {
    expect(formatSeconds(90)).toBe('2m');
    expect(formatSeconds(3_599)).toBe('1h');
    expect(formatSeconds(5 * 86_400)).toBe('5d');
  });
  it('renders a missing value as a dash', () => {
    expect(formatSeconds(null)).toBe('—');
    expect(formatSeconds(Number.NaN)).toBe('—');
  });
});

describe('number formatting', () => {
  it('uses one formatter path: counts are whole, decimals are opt-in', () => {
    expect(formatCount(2.4)).toBe('2');
    expect(formatNumber(2.45, 1)).toBe('2.5');
    expect(formatNumber(1234)).toBe('1,234');
    expect(formatNumber(undefined)).toBe('—');
  });
  it('rounds milliseconds to whole numbers', () => {
    expect(formatMs(120.6)).toBe('121 ms');
  });
});
