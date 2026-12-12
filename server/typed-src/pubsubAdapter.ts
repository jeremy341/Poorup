// Small provider-neutral pub/sub seam. The default adapter is process-local
// and deterministic; Redis or another broker can replace it before horizontal
// mode is enabled without changing room or Socket.IO contracts.
type Payload = null | boolean | number | string | Payload[] | { [key: string]: Payload };
type PayloadResult = { ok: true; value: Payload } | { ok: false; value: null };
type Subscriber = (payload: Payload) => unknown;
type Unsubscribe = () => void;
type PublishResult = { success: true; delivered: number } | { success: false; delivered: 0; error: string };

const MAX_TOPIC_LENGTH = 120;
const MAX_PAYLOAD_BYTES = 100_000;

function safeTopic(topic: unknown) {
  if (typeof topic !== 'string') return '';
  const value = topic.trim();
  // Over-long topics are rejected, not truncated: two long topics sharing a prefix would collide.
  if (value.length > MAX_TOPIC_LENGTH) return '';
  return value && /^[A-Za-z0-9:._/-]+$/.test(value) ? value : '';
}

// { ok, value }: null is a valid payload, so failure cannot be signalled by null.
function parsePayload(payload: unknown): PayloadResult {
  try {
    const serialized = JSON.stringify(payload ?? null);
    if (serialized === undefined || serialized.length > MAX_PAYLOAD_BYTES) return { ok: false, value: null };
    return { ok: true, value: JSON.parse(serialized) as Payload };
  } catch {
    return { ok: false, value: null };
  }
}

function safePayload(payload: unknown) {
  return parsePayload(payload).value;
}

function invalidPublish(closed: boolean, topic: unknown, payload: unknown) {
  if (closed) return true;
  if (!safeTopic(topic)) return true;
  return !parsePayload(payload).ok;
}

export function createPubSubAdapter() {
  const topics = new Map<string, Set<Subscriber>>();
  let closed = false;

  function subscribe(topic: unknown, handler: Subscriber): Unsubscribe {
    const key = safeTopic(topic);
    if (closed) return () => {};
    if (!key) return () => {};
    if (typeof handler !== 'function') return () => {};
    const listeners = topics.get(key) || new Set<Subscriber>();
    listeners.add(handler);
    topics.set(key, listeners);
    return () => {
      listeners.delete(handler);
      // Only drop the topic if it still holds this listener set: a stale call
      // after another subscriber re-created the topic must not remove it.
      if (!listeners.size && topics.get(key) === listeners) topics.delete(key);
    };
  }

  function publish(topic: unknown, payload: unknown): PublishResult {
    const key = safeTopic(topic);
    if (invalidPublish(closed, topic, payload)) return { success: false, delivered: 0, error: 'Topic or payload is invalid.' };
    const listeners = topics.get(key);
    if (!listeners?.size) return { success: true, delivered: 0 };
    let delivered = 0;
    [...listeners].forEach(handler => {
      // Per-delivery copy: subscriber A mutating the payload must never
      // leak into subscriber B's view of the same event.
      try { handler(safePayload(payload)); delivered += 1; } catch { /* subscriber isolation */ }
    });
    return { success: true, delivered };
  }

  function close() {
    closed = true;
    topics.clear();
  }

  return { publish, subscribe, close, topicCount: () => topics.size };
}

export { MAX_TOPIC_LENGTH };
