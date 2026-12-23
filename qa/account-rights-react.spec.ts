import type { BrowserContext, Page } from '@playwright/test';

interface AccountFixture {
  username: string;
  isAdmin?: boolean;
  accountDeactivated?: boolean;
  deletionDueAt?: string;
}

interface DataForm {
  name: 'delete' | 'cancel' | 'recovery';
  account: string;
  trigger: string;
  event: string;
  fill: Record<string, string>;
}

import { test, expect } from '@playwright/test';
import { openApp } from './support/open-app.ts';

// The React account controls and data desk forms must publish the same DOM and
// submit the same requests as the legacy HTML. emitServer is a recorder here:
// no account is created and no account request reaches the server.
test.beforeEach(({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-1920x1080', 'Renderer contract, not a layout check');
  return page.setViewportSize({ width: 1920, height: 1080 });
});

const owner = { username: 'qa_owner' };
const ACCOUNTS: Record<string, AccountFixture | null> = {
  active: owner,
  'active admin': { ...owner, isAdmin: true },
  pending: { ...owner, accountDeactivated: true, deletionDueAt: '2026-10-17T12:00:00.000Z' },
  'pending admin without date': { ...owner, accountDeactivated: true, isAdmin: true },
  guest: null,
};
const FORMS: DataForm[] = [
  { name: 'delete', account: 'active', trigger: '[data-account-delete]', event: 'account-delete-request',
    fill: { password: 'throwaway-pass', phrase: 'DELETE ACCOUNT' } },
  { name: 'cancel', account: 'pending', trigger: '[data-account-cancel-deletion]', event: 'account-delete-cancel',
    fill: { password: 'throwaway-pass' } },
  { name: 'recovery', account: 'active', trigger: '[data-recovery-email]', event: 'account-recovery-email-request',
    fill: { email: 'qa@example.test', password: 'throwaway-pass' } },
];

async function open(page: Page, renderer: string) {
  await openApp(page, `/?client=${renderer}`);
  await page.getByRole('button', { name: 'PROFILE', exact: true }).first().click();
  await page.locator('[data-profile-tab="account"]').click();
  await page.evaluate(async () => {
    const rights = await import('/clientAccountRights.js');
    window.__sent = [];
    window.__owner = { account: { sessionToken: 'qa-session', account: { username: 'qa_owner', deletionRequestId: 'qa-request' } } };
    rights.configureAccountRights({
      state: window.__owner,
      emitServer: (event: string, payload: unknown, ack: Ack) => { window.__sent.push({ event, payload }); window.__ack = ack; },
      announce: () => {},
      refresh: () => {},
    });
  });
}

async function paint(page: Page, account: AccountFixture | null | undefined) {
  await page.evaluate(async (value) => {
    const { renderAccountRights } = await import('/clientAccountRights.js');
    renderAccountRights(value);
    // The app repaints the guest panel on its own schedule; show the signed-in one.
    document.querySelector('#account-guest-state')!.classList.add('is-hidden');
    document.querySelector('#account-signed-state')!.classList.remove('is-hidden');
  }, account);
}

async function describe(page: Page, selector: string) {
  return page.locator(selector).evaluate((root) => {
    const walk = (node: Node): unknown => node.nodeType === 3 ? node.textContent : [
      (node as Element).tagName,
      Object.fromEntries([...(node as Element).attributes].map(a => [a.name, a.value]).filter(([name]) => name !== 'data-client-renderer').sort()),
      ...[...node.childNodes].filter(child => !(child instanceof HTMLElement && child.matches('p.action-status[hidden]:empty'))).map(walk),
    ];
    // An action may leave an empty, hidden status note behind, depending on timing. Nobody sees or hears it.
    const emptyStatus = (node: Node) => node instanceof HTMLElement && node.matches('p.action-status[hidden]:empty');
    return [...root.childNodes].filter(node => !emptyStatus(node)).map(walk);
  });
}

const rendererOf = (page: Page, selector: string) => page.locator(selector).evaluate((el: HTMLElement) => el.dataset.clientRenderer || 'html');

async function pair(page: Page, context: BrowserContext): Promise<[Page, Page]> {
  const legacy = await context.newPage();
  await legacy.setViewportSize({ width: 1920, height: 1080 });
  await open(page, 'react');
  await open(legacy, 'legacy');
  return [page, legacy];
}

test('account controls match the legacy markup in every state', async ({ page, context }) => {
  const [react, legacy] = await pair(page, context);
  for (const [name, account] of Object.entries(ACCOUNTS)) {
    await paint(react, account);
    await paint(legacy, account);
    expect(await describe(react, '#account-rights-content'), name).toEqual(await describe(legacy, '#account-rights-content'));
  }
  await paint(react, ACCOUNTS.active);
  await paint(legacy, ACCOUNTS.active);
  expect(await rendererOf(react, '#account-rights-content')).toBe('react');
  expect(await rendererOf(legacy, '#account-rights-content')).toBe('html');
});

async function submitJourney(page: Page, form: DataForm) {
  const password = page.locator('#account-rights-password');
  const send = page.locator('#account-rights-form button[type=submit]');
  const error = page.locator('#account-rights-form-error');
  const record: unknown[] = [];
  await paint(page, ACCOUNTS[form.account]);
  await page.locator(`#account-rights-content ${form.trigger}`).click();
  await expect(password).toBeFocused();
  record.push(await describe(page, '#account-card'));
  const expected = new URL(page.url()).searchParams.get('client') === 'react' ? 'react' : 'html';
  expect(await rendererOf(page, '#account-card > .account-rights-dialog')).toBe(expected);
  // Required fields: an empty native submit sends nothing.
  await send.click();
  expect(await page.evaluate(() => window.__sent.length)).toBe(0);
  for (const [field, value] of Object.entries(form.fill)) await page.locator(`#account-rights-${field}`).fill(value);
  await password.press('Enter');
  await expect(send).toBeDisabled();
  await expect(send).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => window.__ack({ success: false, error: 'Refused for QA.' }));
  await expect(error).toHaveText('Refused for QA.');
  await expect(send).toBeEnabled();
  await expect(send).not.toHaveAttribute('aria-busy');
  await expect(password).toHaveValue('throwaway-pass');
  record.push(await describe(page, '#account-card'));
  await send.click();
  await page.evaluate(() => window.__ack(null));
  await expect(error).toHaveText('The server could not process that request.');
  // Closing keeps the hidden form as it is; reopening starts from empty fields.
  await page.locator('#account-rights-close').click();
  await expect(page.locator('#account-modal')).toBeHidden();
  await expect(page.locator(`#account-rights-content ${form.trigger}`)).toBeFocused();
  record.push(await password.inputValue());
  await page.locator(`#account-rights-content ${form.trigger}`).click();
  await expect(password).toHaveValue('');
  await expect(error).toHaveText('');
  await expect(page.locator('#account-card > *')).toHaveCount(1);
  for (const [field, value] of Object.entries(form.fill)) await page.locator(`#account-rights-${field}`).fill(value);
  await send.click();
  await page.evaluate(() => window.__ack({ success: true, dueAt: '2026-10-17T12:00:00.000Z', requestId: 'qa-request' }));
  await expect(page.locator('#account-modal')).toBeHidden();
  record.push(await describe(page, '#account-rights-content'));
  record.push(await page.evaluate(() => window.__owner.account.account));
  const sent = await page.evaluate(() => window.__sent.splice(0));
  return { record, sent };
}

// requestId and requestedAt are clock values.
const settled = (value: Awaited<ReturnType<typeof submitJourney>>): Awaited<ReturnType<typeof submitJourney>> => JSON.parse(JSON.stringify(value)
  .replace(/delete-\d+/g, 'delete-time')
  .replace(/"deletionRequestedAt":"[^"]+"/g, '"deletionRequestedAt":"time"'));

for (const form of FORMS) {
  test(`${form.name} form submits the same requests from both renderers`, async ({ page, context }) => {
    const [react, legacy] = await pair(page, context);
    const fromReact = settled(await submitJourney(react, form));
    const fromLegacy = settled(await submitJourney(legacy, form));
    expect(fromReact).toEqual(fromLegacy);
    expect(fromReact.sent.map(request => request.event)).toEqual([form.event, form.event, form.event]);
    // The typed values must reach the server.
    expect(fromReact.sent[0]!.payload).toEqual({
      sessionToken: 'qa-session',
      currentPassword: 'throwaway-pass',
      ...({
        delete: { typedPhrase: 'DELETE ACCOUNT', requestId: 'delete-time' },
        cancel: { requestId: 'qa-request' },
        recovery: { email: 'qa@example.test' },
      })[form.name],
    });
  });
}

async function sessionActions(page: Page) {
  const status = page.locator('#account-rights-status');
  const revoke = page.locator('[data-account-revoke-sessions]');
  await paint(page, ACCOUNTS.active);
  await page.locator('[data-account-export]').click();
  await page.evaluate(() => window.__ack({ success: false, error: 'No export for QA.' }));
  await expect(status).toHaveText('No export for QA.');
  await revoke.click();
  await expect(revoke).toBeDisabled();
  await page.evaluate(() => window.__ack({ success: true }));
  await expect(status).toHaveText('OTHER SESSIONS REVOKED');
  await expect(revoke).toBeEnabled();
  // A repaint drops the message and a pending disabled state.
  await revoke.click();
  await paint(page, ACCOUNTS.active);
  await expect(status).toHaveText('ACCOUNT CONTROLS');
  await expect(revoke).toBeEnabled();
  return page.evaluate(() => window.__sent.splice(0));
}

test('export and session revocation send the same requests', async ({ page, context }) => {
  const [react, legacy] = await pair(page, context);
  const fromReact = await sessionActions(react);
  expect(fromReact).toEqual(await sessionActions(legacy));
  expect(fromReact.map(request => request.event)).toEqual(['account-export', 'account-revoke-sessions', 'account-revoke-sessions']);
});
