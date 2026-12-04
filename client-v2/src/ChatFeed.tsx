import { memo } from 'react';

import type { ChatFeedModel } from "./gameplay/tableCommunication.js";

export type { ChatFeedModel } from "./gameplay/tableCommunication.js";

const Message = memo(function Message({ row }: { readonly row: ChatFeedModel["rows"][number] }) {
  if (row.kind === 'system') {
    return <p className="t-body chat-line"><span className="ink-3">{'» '}</span><span className="g-muted">{row.text}</span></p>;
  }
  return <p className="t-body chat-line"><span style={{ color: row.color }}>{row.who}:</span>{' '}<span className="ink-2">{row.text}</span></p>;
});

// The role=log container, scroll threshold and composer stay owned by the shared client.
export function ChatFeed({ rows }: ChatFeedModel) {
  return rows.map(row => <Message key={row.key} row={row} />);
}
