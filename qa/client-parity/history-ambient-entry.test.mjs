import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

const formatter = new URL('../../public/clientHistoryFormat.js', import.meta.url).href;

test('history dates retain the browser-local day and en-US wording; money retains raw locale and signs', () => {
  // Set the default Intl locale before startup; the child needs only a pure formatter.
  const script = `
    const { formatHistoryDate, formatHistoryDateTime, formatHistoryMoney, formatSignedMoney } = await import(process.argv[1]);
    const iso = '2026-11-29T17:05:00Z';
    const ms = Date.parse(iso);
    const dates = [iso, ms, new Date(iso), { valueOf: () => ms }, 0, null, '', false, 'not a date'];
    const amounts = [1234.5, '-1234.5', 0, -0, ' ', null, Infinity, 'invalid', true];
    const format = (fn, values) => values.map(value => fn(value, 'MISSING'));
    console.log(JSON.stringify({
      locale: Intl.NumberFormat().resolvedOptions().locale,
      date: format(formatHistoryDate, dates), dateTime: format(formatHistoryDateTime, dates),
      money: format(formatHistoryMoney, amounts), signed: format(formatSignedMoney, amounts),
      defaults: [formatHistoryDate(undefined), formatHistoryDateTime(NaN), formatHistoryMoney(undefined), formatSignedMoney(undefined)],
    }));`;
  const formatted = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script, formatter], {
    encoding: 'utf8', env: { ...process.env, TZ: 'Pacific/Kiritimati', LANG: 'de_DE.UTF-8', LC_ALL: 'de_DE.UTF-8' },
  }));
  const expectedDates = value => [value, value, value, value, 'MISSING', 'MISSING', 'MISSING', 'MISSING', 'MISSING'];
  assert.deepEqual(formatted, {
    locale: 'de-DE',
    date: expectedDates('NOV 30, 2026'),
    dateTime: expectedDates('NOV 30, 2026 · 07:05 AM'),
    money: ['$1.234,5', '$-1.234,5', '$0', '$-0', '$0', 'MISSING', 'MISSING', 'MISSING', '$1'],
    signed: ['+$1.234,5', '-$1.234,5', '$0', '$0', '$0', 'MISSING', 'MISSING', 'MISSING', '+$1'],
    defaults: Array(4).fill('NOT RECORDED'),
  });
});

test('the existing ambient entry owns one Home clock interval and never schedules a disabled Patrol flight', async () => {
  const intervals = new Map(), pendingTimeouts = [];
  const clock = { textContent: '--:--', dateTime: '' };
  const score = { textContent: '000' };
  const status = { textContent: 'STANDBY' };
  const selectors = { '#home-local-time': clock, '#home-patrol-score': score, '#home-patrol-status': status };
  let sequence = 0;
  globalThis.document = { querySelector: selector => selectors[selector] || null };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.sessionStorage = { getItem: () => null, setItem() {} };
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    setInterval(run, delay) {
      intervals.set(++sequence, { run, delay });
      return sequence;
    },
    clearInterval: id => intervals.delete(id),
    setTimeout: (_run, delay) => pendingTimeouts.push(delay),
    clearTimeout() {},
  };
  const ambient = await import('../../public/clientHomeAmbient.js');
  ambient.startHomeClock();
  assert.doesNotThrow(() => new Date(clock.dateTime).toISOString());
  assert.match(clock.textContent, /^\d{2}:\d{2}$/);
  const started = [...intervals.keys()];
  assert.equal(started.length, 1);
  assert.equal(intervals.get(started[0]).delay, 15_000);
  assert.equal(intervals.get(started[0]).run, ambient.renderHomeLocalTime);
  ambient.startHomeClock();
  assert.equal(intervals.has(started[0]), false);
  assert.equal(intervals.size, 1);
  ambient.stopHomeClock();
  assert.equal(intervals.size, 0);
  ambient.scheduleHomeHelicopter();
  ambient.hitHomeHelicopter();
  ambient.stopHomeHelicopter();
  ambient.renderPatrolHud('unexpected');
  assert.equal(score.textContent, '000');
  assert.equal(status.textContent, 'STANDBY');
  assert.deepEqual(pendingTimeouts, []);
});
