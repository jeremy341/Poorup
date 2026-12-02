interface Token {
  readonly kind: 'text' | 'number';
  readonly value: string;
}

interface LogRow {
  readonly age: number;
  readonly ordinal: string;
  readonly tokens: readonly Token[];
}

export interface GameLogModel {
  readonly placement: 'board' | 'drawer';
  readonly rows: readonly LogRow[];
}

function Line({tokens}: {tokens: readonly Token[]}) {
  return tokens.map(({kind,value},i)=>kind==='number'?<span key={i} className="log-num">{value}</span>:value);
}

// The shared controller owns room changes, both scroll policies, visibility,
// live status and focus. Children receive only that seat’s existing log text.
export function GameLog({placement,rows}: GameLogModel) {
  if (placement==='drawer') return rows.length
    ? rows.map(row=><p key={row.age} className="t-body log-line"><span className="log-n">{row.ordinal+' '}</span><Line tokens={row.tokens} /></p>)
    : <p className="t-body ink-3">NO ENTRIES YET.</p>;
  return rows.map(row=><p key={row.age} className="board-feed-line" data-age={row.age}><Line tokens={row.tokens} /></p>);
}
