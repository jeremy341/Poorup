import dns from 'node:dns/promises';
import { DEFAULT_TIMEOUT_MS, deriveProviderEndpoint, detectProtocolFromUrl } from './aiProviderModel.js';
import { providerAbortError, raceProviderResolutionWithAbort, safePinnedProviderFetch, validateProviderResolution, } from './aiProviderTransport.js';
function probeSystemPrompt() {
    return 'You are a connectivity probe. Return JSON only with exactly this shape: {"ok":true}. Do not mention secrets, tools, or game state.';
}
function probePayload(protocol, model) {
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
export function extractProviderText(payload, protocol = 'chat') {
    const value = payload;
    if (protocol === 'responses')
        return extractResponsesText(value);
    return extractChatText(value);
}
function extractResponsesText(payload) {
    if (typeof payload?.output_text === 'string')
        return payload.output_text;
    return responsesTextParts(payload).join('\n');
}
function responsesTextParts(payload) {
    const output = Array.isArray(payload?.output) ? payload.output : [];
    return output.flatMap(item => responseContentParts(item))
        .map(part => responsePartText(part))
        .filter(Boolean);
}
function responseContentParts(item) {
    if (Array.isArray(item?.content))
        return item.content;
    return [];
}
function responsePartText(part) {
    if (typeof part?.text !== 'string')
        return '';
    return part.text;
}
function extractChatText(payload) {
    const content = chatMessageContent(payload);
    if (typeof content === 'string')
        return content;
    if (!Array.isArray(content))
        return '';
    return content.map(part => responsePartText(part)).filter(Boolean).join('\n');
}
function chatMessageContent(payload) {
    return payload?.choices?.[0]?.message?.content;
}
function classifyProbeFailure(status) {
    if (status === 401 || status === 403)
        return 'auth';
    if (status === 402 || status === 429)
        return 'quota';
    if (status === 408 || status === 504)
        return 'timeout';
    return 'provider';
}
function probeProtocols(config) {
    if (config.protocol !== 'auto')
        return [config.protocol];
    const inferred = detectProtocolFromUrl(config.baseUrl);
    return inferred ? [inferred, inferred === 'chat' ? 'responses' : 'chat'] : ['chat', 'responses'];
}
export async function probeProvider(config, fetchImpl = globalThis.fetch, now = () => Date.now(), { resolveHost = dns.lookup, allowPrivateEndpoints = false, requestImpl } = {}) {
    const startedAt = now();
    if (!config?.apiKey)
        return { ok: false, protocol: null, reason: 'auth', latencyMs: 0, testedAt: new Date().toISOString() };
    if (typeof fetchImpl !== 'function' && typeof requestImpl !== 'function')
        return { ok: false, protocol: null, reason: 'network', latencyMs: 0, testedAt: new Date().toISOString() };
    for (const protocol of probeProtocols(config)) {
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        const timeout = setTimeout(() => controller?.abort(), config.timeoutMs || DEFAULT_TIMEOUT_MS);
        try {
            const requestUrl = deriveProviderEndpoint(config.baseUrl, protocol);
            const requestOptions = {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
                signal: controller?.signal,
                redirect: 'error',
                body: JSON.stringify(probePayload(protocol, config.model)),
            };
            const response = typeof requestImpl === 'function'
                ? await safePinnedProviderFetch(requestUrl, requestOptions, { resolveHost, allowPrivateEndpoints, requestImpl })
                : await (async () => {
                    await raceProviderResolutionWithAbort(validateProviderResolution(requestUrl, { resolveHost, allowPrivateEndpoints }), requestOptions.signal);
                    if (requestOptions.signal?.aborted)
                        throw providerAbortError();
                    return fetchImpl(requestUrl, requestOptions);
                })();
            if (!response?.ok) {
                const reason = classifyProbeFailure(response?.status);
                if (config.protocol === 'auto' && [404, 405].includes(Number(response?.status)))
                    continue;
                return { ok: false, protocol: null, reason, latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
            }
            let payload;
            try {
                payload = await response.json();
            }
            catch {
                return { ok: false, protocol: null, reason: 'invalid-response', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
            }
            const textValue = extractProviderText(payload, protocol).trim();
            try {
                const parsed = JSON.parse(textValue);
                if (parsed?.ok !== true)
                    throw new Error('probe response shape');
            }
            catch {
                if (config.protocol === 'auto')
                    continue;
                return { ok: false, protocol: null, reason: 'invalid-response', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
            }
            return { ok: true, protocol, reason: null, latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
        }
        catch (error) {
            const aborted = error?.name === 'AbortError';
            if (config.protocol === 'auto' && !aborted)
                continue;
            return { ok: false, protocol: null, reason: aborted ? 'timeout' : 'network', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
        }
        finally {
            clearTimeout(timeout);
        }
    }
    return { ok: false, protocol: null, reason: 'unsupported', latencyMs: Math.max(0, now() - startedAt), testedAt: new Date().toISOString() };
}
