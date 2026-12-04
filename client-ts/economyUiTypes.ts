// Transitional types for the one shared client acknowledgement seam. Older
// controllers still supply the same JS emitter; the typed controllers narrow
// their individual event/payload/response contracts at this boundary.
export type ClientEmit<Event extends string, Payload, Response> = (
  event: Event, payload: Payload, ack: (response?: Response) => void,
) => void;

interface AckOptions<Response> {
  timeoutMs?: number;
  onResponse?: (response?: Response) => void;
  onTimeout?: () => void;
}

export type EmitWithTimeout = <Event extends string, Payload, Response>(
  emit: ClientEmit<Event, Payload, Response>,
  event: Event,
  payload: Payload,
  options?: AckOptions<Response>,
) => () => void;

export type EmitIntent = <Event extends string, Payload, Response>(
  emit: ClientEmit<Event, Payload, Response>,
  key: string,
  event: Event,
  payload: Payload,
  options?: AckOptions<Response>,
) => boolean;
