import { memo, useLayoutEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { BoardTilesModel, TileView } from './contracts';
import { PixelFace } from './PixelFace';

const STRIP_EDGES: Record<TileView['side'], CSSProperties> = {
  bottom: { top: 0, left: 0, right: 0, height: 'var(--tile-strip-size)', borderBottom: '1px solid var(--edge-0)' },
  top: { bottom: 0, left: 0, right: 0, height: 'var(--tile-strip-size)', borderTop: '1px solid var(--edge-0)' },
  left: { top: 0, bottom: 0, right: 0, width: 'var(--tile-strip-size)', borderLeft: '1px solid var(--edge-0)' },
  right: { top: 0, bottom: 0, left: 0, width: 'var(--tile-strip-size)', borderRight: '1px solid var(--edge-0)' },
};

// This static sprite leaf shares Poorup's existing art registry. It renders a
// stable, empty host; only the sprite hydrator writes SVG into that leaf.
function Plate({ sprite, classes }: { sprite: string; classes: string }) {
  return <span className={`tile-plate ${classes}`} data-sprite={sprite} data-size="2" aria-hidden="true" />;
}

function CornerFace({ tile }: { tile: TileView }) {
  if (tile.kind === 'corner-go') return <>
    <span className="go-big"><Plate sprite="board-start" classes="tile-plate-start" />GO</span>
    <span className="t-tile tile-name" style={{ color: '#a79d7d' }}>COLLECT</span>
    <span className="t-tile tile-price" style={{ color: '#cfa75f' }}>$200</span>
  </>;
  if (tile.kind === 'corner-jail') return <span className="passing-by-corner-layout">
    <span className="t-tile tile-name passing-by-corner-label">PASSING BY</span>
    <span className="passing-by-prison-zone" aria-hidden="true"><Plate sprite="board-passing" classes="passing-by-bars-art tile-plate-corner" /></span>
    <span className="passing-by-token-anchor passing-by-token-anchor-pass" data-tile-anchor="passing" aria-hidden="true" />
    <span className="passing-by-token-anchor passing-by-token-anchor-prison" data-tile-anchor="prison" aria-hidden="true" />
  </span>;
  if (tile.kind === 'corner-go-jail') return <>
    <Plate sprite="board-prison" classes="jail-bars tile-plate-corner" />
    <span className="t-tile tile-name" style={{ color: 'var(--red-bright)' }}>PRISON</span>
  </>;
  return <><Plate sprite="board-vacation" classes="tile-plate-corner" /><span className="t-tile tile-name">{tile.name}</span></>;
}

function SpaceFace({ tile }: { tile: TileView }) {
  const name = <span className="t-tile tile-name">{tile.name}</span>;
  const price = tile.price == null ? null : <span className="t-tile tile-price">{tile.kind === 'tax' ? 'PAY ' : ''}${tile.price}</span>;
  if (tile.kind === 'property') return <span className="tile-face">{name}{price}</span>;
  if (tile.kind === 'chance' || tile.kind === 'chest') {
    return <span className="tile-face tile-face-special"><Plate sprite={tile.plate} classes="tile-icon tile-icon-large" />{tile.kind === 'chest' && name}</span>;
  }
  return <span className={`tile-face tile-face-special${tile.kind === 'tax' ? ' tile-face-tax' : ''}`}>{name}<span className="tile-meta"><Plate sprite={tile.plate} classes={tile.kind === 'railroad' ? 'tile-icon airport-mark' : 'tile-icon'} />{price}</span></span>;
}

function TileContents({ tile }: { tile: TileView }) {
  if (tile.corner) return <CornerFace tile={tile} />;
  const strip = { background: `color-mix(in srgb, ${tile.groupColor} 78%, var(--surface-2))`, ...STRIP_EDGES[tile.side] };
  const owner = tile.owner;
  return <>
    {tile.group && <span className="tile-strip" style={strip}><Plate sprite={`district-${tile.group.replaceAll(' ', '-')}`} classes="tile-district-plate" /></span>}
    <span className="tile-owner" style={{ display: owner ? 'block' : 'none' }}>{owner && <PixelFace {...owner.avatar} />}</span>
    <SpaceFace tile={tile} />
  </>;
}

function tilePositionStyle(tile: TileView) {
  const style: CSSProperties & { '--tile-owner'?: string } = { gridColumn: tile.col, gridRow: tile.row };
  if (tile.owner) style['--tile-owner'] = tile.owner.color;
  return style;
}

const BoardSpace = memo(function BoardSpace({ tile, onInspect }: { tile: TileView; onInspect: BoardTilesModel['onInspect'] }) {
  const node = useRef<HTMLButtonElement>(null);
  const own = Boolean(tile.owner);
  useLayoutEffect(() => {
    // Keep ownership/mortgage presentation declarative without resetting a
    // running stamp or arrival class that the shared motion engine owns.
    const element = node.current;
    element?.classList.toggle('is-corner', tile.corner);
    element?.classList.toggle('is-highlight', tile.highlighted);
    element?.classList.toggle('is-mortgaged', tile.mortgaged);
    element?.classList.toggle('is-owned', own);
  }, [tile.corner, tile.highlighted, tile.mortgaged, own]);
  const building = tile.building;
  return <button ref={node} className={tile.className} data-tile={tile.index} tabIndex={-1} aria-label={tile.label} aria-disabled={tile.inspectable ? undefined : true} style={tilePositionStyle(tile)} onClick={event => {
    if (tile.inspectable) onInspect(tile.index, event.currentTarget);
  }}>
    <TileContents tile={tile} />
    <span className={`tile-build side-${tile.side}`}>{building && Array.from({ length: building.count }, (_, index) => <PixelFace key={index} {...building.face} />)}</span>
  </button>;
});

export function BoardTiles({ tiles, generation, onInspect }: BoardTilesModel) {
  return tiles.map(tile => <BoardSpace key={`${generation}:${tile.index}`} tile={tile} onInspect={onInspect} />);
}
