type MailEnvironment = NodeJS.ProcessEnv;
type MailConfig = { apiUrl?: unknown; apiKey?: unknown; from?: unknown };
type TransportOptions = {
  method: 'POST';
  redirect: 'error';
  headers: { 'content-type': 'application/json'; Authorization: string };
  body: string;
  signal: AbortSignal;
};
type TransportResponse = { ok: boolean; status: number };
type MailTransport = (url: string, options: TransportOptions) => TransportResponse | null | undefined | Promise<TransportResponse | null | undefined>;
type MailOptions = {
  config?: MailConfig;
  env?: MailEnvironment;
  fetchImpl?: MailTransport | null;
  timeoutMs?: unknown;
  maxAttempts?: number;
  sleep?(delay: number): unknown;
};
type MailMessage = { to?: unknown; subject?: unknown; template?: unknown; variables?: Readonly<Record<string, unknown>> | null };
type MailResult =
  | { success: true; status: number }
  | { success: false; code: 'MAIL_NOT_CONFIGURED' | 'MAIL_REQUEST_INVALID' | 'MAIL_UNAVAILABLE' }
  | { success: false; code: 'MAIL_SEND_FAILED'; retryable: true; reason: 'provider-error' | 'unknown' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_TEMPLATES = new Set<unknown>(['recovery-email-verification', 'password-reset', 'deletion-requested', 'deletion-cancelled', 'account-deleted', 'recovery-email-verified']);
const VARIABLE_KEYS = new Set(['actionUrl', 'dueAt', 'username']);

function cleanEmail(value: unknown) {
  const email = typeof value === 'string' ? value.trim().slice(0, 254) : '';
  return EMAIL_RE.test(email) ? email : '';
}

function cleanText(value: unknown, max = 200) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f]/gu, '').slice(0, max) : '';
}

function allowedMailEndpoint(value: string, env: MailEnvironment) {
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    const mode = String(env.NODE_ENV || '').trim().toLowerCase();
    return url.protocol === 'http:' && ['development', 'test'].includes(mode)
      && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function createMailAdapter({
  config = {}, env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 8_000, maxAttempts = 2,
  sleep = () => Promise.resolve(),
}: MailOptions = {}) {
  const apiUrl = cleanText(config.apiUrl ?? env.POORUP_MAIL_API_URL, 500);
  const key = config.apiKey ?? env.POORUP_MAIL_API_KEY;
  const apiKey = typeof key === 'string' ? key : '';
  const from = cleanText(config.from ?? env.POORUP_MAIL_FROM, 254);
  const configured = Boolean(apiUrl && apiKey && from && allowedMailEndpoint(apiUrl, env));

  async function send({ to, subject, template, variables = {} }: MailMessage = {}): Promise<MailResult> {
    const recipient = cleanEmail(to);
    if (!configured) return { success: false, code: 'MAIL_NOT_CONFIGURED' };
    if (!recipient || !ALLOWED_TEMPLATES.has(template)) return { success: false, code: 'MAIL_REQUEST_INVALID' };
    if (typeof fetchImpl !== 'function') return { success: false, code: 'MAIL_UNAVAILABLE' };
    const safeVariables = Object.fromEntries(Object.entries(variables || {}).filter(([key]) => VARIABLE_KEYS.has(key)).map(([key, value]) => [key, cleanText(value, 600)]));
    const body = JSON.stringify({ to: recipient, from, subject: cleanText(subject, 160), template, variables: safeVariables });
    let lastError: unknown = null;
    for (let attempt = 0; attempt < Math.max(1, maxAttempts); attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(500, Number(timeoutMs) || 8_000));
      try {
        const response = await fetchImpl(apiUrl, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', Authorization: `Bearer ${apiKey}` }, body, signal: controller.signal });
        if (response?.ok) return { success: true, status: response.status };
        lastError = new Error(`mail status ${Number(response?.status) || 0}`);
      } catch (error) {
        lastError = error;
      } finally {
        clearTimeout(timer);
      }
      if (attempt + 1 < Math.max(1, maxAttempts)) await sleep(25 * (attempt + 1));
    }
    return { success: false, code: 'MAIL_SEND_FAILED', retryable: true, reason: lastError ? 'provider-error' : 'unknown' };
  }

  return { send, configured };
}
