import dns from 'node:dns/promises';
import { DEFAULT_TIMEOUT_MS, deriveProviderEndpoint, detectProtocolFromUrl, type ProviderProtocol, type ProviderTestResult } from './aiProviderModel.js';
import {
  providerAbortError, raceProviderResolutionWithAbort, safePinnedProviderFetch, validateProviderResolution,
  type ProviderRequest, type ProviderResponse, type ResolveHost,
} from './aiProviderTransport.js';

type ContentPart = { text?: unknown };
type ProviderPayload = {
  output_text?: unknown;
  output?: ({ content?: unknown } | null | undefined)[];
  choices?: { message?: { content?: unknown } }[];
};
type TestProfile = { apiKey?: string; baseUrl: string; model: string; protocol: ProviderProtocol; timeoutMs?: number };
type ProbeOptions = { resolveHost?: ResolveHost; allowPrivateEndpoints?: boolean; requestImpl?: ProviderRequest };
type ProbeRequest = {
  method: 'POST';
  headers: Record<string, string>;
  signal?: AbortSignal;
  redirect: 'error';
  body: string;
};
export type ProviderProbeFetch = (url: string, options: ProbeRequest) => Promise<ProviderResponse>;
export type ProbeOutcome = ProviderTestResult & { testedAt: string };

function probeSystemPrompt() {
  return 'You are a connectivity probe. Return JSON only with exactly this shape: {"ok":true}. Do not mention secrets, tools, or game state.';
}

function probePayload(protocol: ProviderProtocol, model: string) {
  if (protocol === 'responses') {
    return {
      model,
      store: false,
      max_output_tokens: 24,
      text: { format: { type: 'json_object' } },
      input: [
        { role: 'system', content: [{ type: 'input_text', text: probeSystemPrompt() }] },
        { role: 'user', content: [{ type: 'input_text', text: 'Return {"ok":true}.' }] },
      ],
    };
  }
  return {
    model,
    temperature: 0,
    max_tokens: 24,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: probeSystemPrompt() },
      { role: 'user', content: 'Return {"ok":true}.' },
    ],
  };
}

export function extractProviderText(payload: unknown, protocol: unknown = 'chat') {
  const value = payload as ProviderPayload | null | undefined;
  if (protocol === 'responses') return extractResponsesText(value);
  return extractChatText(value);
}

function extractResponsesText(payload: ProviderPayload | null | undefined) {
  if (typeof payload?.output_text === 'string') return payload.output_text;
  return responsesTextParts(payload).join('\n');
}

function responsesTextParts(payload: ProviderPayload | null | undefined) {
  const output = Array.isArray(payload?.output) ? payload.output : [];
  return output.flatMap(item => responseContentParts(item))
    .map(part => responsePartText(part))
    .filter(Boolean);
}

function responseContentParts(item: { content?: unknown } | null | undefined): ContentPart[] {
  if (Array.isArray(item?.content)) return item.content;
  return [];
}

function responsePartText(part: ContentPart | null | undefined) {
  if (typeof part?.text !== 'string') return '';
  return part.text;
}

function extractChatText(payload: ProviderPayload | null | undefined) {
  const content = chatMessageContent(payload);
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(part => responsePartText(part)).filter(Boolean).join('\n');
}

function chatMessageContent(payload: ProviderPayload | null | undefined) {
  return payload?.choices?.[0]?.message?.content;
}

function classifyProbeFailure(status: number | undefined) {
  if (status === 401 || status === 403) return 'auth';
  if (status === 402 || status === 429) return 'quota';
  if (status === 408 || status === 504) return 'timeout';
  return 'provider';
}

function probeProtocols(config: TestProfile): ProviderProtocol[] {
  if (config.protocol !== 'auto') return [config.protocol];
  const inferred = detectProtocolFromUrl(config.baseUrl);
  return inferred ? [inferred, inferred === 'chat' ? 'responses' : 'chat'] : ['chat', 'responses'];
}

export async function probeProvider(
  config: TestProfile | null | undefined,
  fetchImpl: ProviderProbeFetch = globalThis.fetch,
  now = () => Date.now(),
  { resolveHost = dns.lookup, allowPrivateEndpoints = false, requestImpl }: ProbeOptions = {},
): Promise<ProbeOutcome> {
  const startedAt = now();
  if (!config?.apiKey) return { ok: false, protocol: null, reason: 'auth', latencyMs: 0, testedAt: new Date().toISOString() };
  if (typeof fetchImpl !== 'function' && typeof requestImpl !== 'function') return { ok: false, protocol: null, reason: 'network', latencyMs: 0, testedAt: new Date().toISOString() };
  for (const protocol of probeProtocols(config)) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = setTimeout(() => controller?.abort(), config.timeoutMs || DEFAULT_TIMEOUT_MS);
    try {
      const requestUrl = deriveProviderEndpoint(config.baseUrl, protocol);
      const requestOptions: ProbeRequest = {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
        signal: controller?.signal,
        redirect: 'error',
        body: JSON.stringify(probePayload(protocol, config.model)),
      };
      const response = typeof requestImpl === 'function'
        ? await safePinnedProviderFetch(requestUrl, requestOptions, { resolveHost, allowPrivateEndpoints, requestImpl })
        : await (async () => {
          await raceProviderResolutionWithAbort(
            validateProviderResolution(requestUrl, { resolveHost, allowPrivateEndpoints }),
            requestOptions.signal
          );
          if (requestOptions.signal?.aborted) throw providerAbortError();
          return fetchImpl(requestUrl, requestOptions);
        })();
      if (!response?.ok) {
        const reason = classifyProbeFailure(response?.status);
        if (config.protocol === 'auto' && [404, 405].includes(Number(response?.status))) continue;
        return { ok: false, protocol: null, reason, latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
      }
      let payload: unknown;
      try { payload = await response.json(); } catch { return { ok: false, protocol: null, reason: 'invalid-response', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() }; }
      const textValue = extractProviderText(payload, protocol).trim();
      try {
        const parsed = JSON.parse(textValue) as { ok?: unknown } | null;
        if (parsed?.ok !== true) throw new Error('probe response shape');
      } catch {
        if (config.protocol === 'auto') continue;
        return { ok: false, protocol: null, reason: 'invalid-response', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
      }
      return { ok: true, protocol, reason: null, latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
    } catch (error) {
      const aborted = (error as { name?: unknown } | null)?.name === 'AbortError';
      if (config.protocol === 'auto' && !aborted) continue;
      return { ok: false, protocol: null, reason: aborted ? 'timeout' : 'network', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
    } finally {
      clearTimeout(timeout);
    }
  }
  return { ok: false, protocol: null, reason: 'unsupported', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
}
