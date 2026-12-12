// The server remains the rules/authorization authority. These are the ten
// command shapes produced by the stock table's controllers. Unported and
// future shapes fall through unchanged to the original packet builder.
type Fields = Readonly<Record<string, unknown>>;
type DeedAction = 'mortgage' | 'unmortgage' | 'build-house' | 'sell-house';
type CorePayloads = {
  'start-game': Fields;
  'roll-dice': Fields & { readonly requestId: string };
  'end-turn': Fields & { readonly requestId: string };
  'purchase-property': Fields & { readonly tileIndex: number };
  'decline-property': Fields & { readonly tileIndex: number };
  'auction-bid': Fields & { readonly amount: number };
  'manage-property': Fields & { readonly tileIndex: number; readonly action: DeedAction };
  'pay-jail-fine': Fields;
  'use-jail-free': Fields;
  'declare-bankruptcy': Fields;
};
type CommandName = keyof CorePayloads;
export type CoreCommand = { [K in CommandName]: { readonly event: K; readonly payload: CorePayloads[K] } }[CommandName];
type Ack = ((response: unknown) => void) | undefined;
type Send = <K extends CommandName>(event: K, packet: CorePayloads[K], ack: Ack) => void;

const deedActions: ReadonlySet<unknown> = new Set(['mortgage', 'unmortgage', 'build-house', 'sell-house']);
function isDeedAction(action: unknown): action is DeedAction {
  return deedActions.has(action);
}

function readPropertyCommand(event: string, value: Fields): CoreCommand | null {
  switch (event) {
    case 'purchase-property':
    case 'decline-property':
      return typeof value.tileIndex === 'number' ? { event, payload: { ...value, tileIndex: value.tileIndex } } : null;
    case 'auction-bid':
      return typeof value.amount === 'number' ? { event, payload: { ...value, amount: value.amount } } : null;
    case 'manage-property': {
      const { action, tileIndex } = value;
      if (typeof tileIndex !== 'number' || !isDeedAction(action)) return null;
      return { event, payload: { ...value, tileIndex, action } };
    }
    default:
      return null;
  }
}

function readCoreCommand(event: string, value: Fields): CoreCommand | null {
  switch (event) {
    case 'start-game':
    case 'pay-jail-fine':
    case 'use-jail-free':
    case 'declare-bankruptcy':
      return { event, payload: value };
    case 'roll-dice':
    case 'end-turn':
      return typeof value.requestId === 'string' ? { event, payload: { ...value, requestId: value.requestId } } : null;
    default:
      return readPropertyCommand(event, value);
  }
}

/** Called after the existing emitter has added client/room/session/retry
 * metadata and guarded the callback. Never opens a transport, infers the
 * room or retries. Returning false leaves unported packets to the old path. */
export function sendCoreGameCommand(event: string, packet: Fields, ack: Ack, send: Send): boolean {
  const command = readCoreCommand(event, packet);
  if (!command) return false;
  send(command.event, command.payload, ack);
  return true;
}
