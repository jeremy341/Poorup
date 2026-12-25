import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBoardPieces } from '../../public/typed-client/gameplay/boardPieces.js';
import { createWalkTimeline } from '../../public/clientBoardMotion.js';
import { defaultStackOffset, startTileStackOffset } from '../../public/clientBoardStack.js';

function pieceFixture() {
  const tiles = new Map(), nodes = new Map();
  const classList = () => {
    const classes = new Set();
    return {
      add: (...names) => names.forEach(value => classes.add(value)),
      remove: (...names) => names.forEach(value => classes.delete(value)),
      toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
      contains: name => classes.has(name),
    };
  };
  const makeNode = () => {
    const css = new Map();
    return {
      dataset: {}, css, classList:classList(),
      style: { setProperty: (key,value) => css.set(key,value) },
      offsetWidth: 26, remove() { nodes.delete(this.dataset.player); },
    };
  };
  const rect = left => ({ left, top:10, width:20, height:20 });
  for (let index = 0; index < 40; index++) tiles.set(index, {
    getBoundingClientRect: () => rect(20 + 20*index),
    querySelector: () => null,
  });
  const doc = {
    createElement: makeNode,
    querySelector(selector) {
      if (selector === '#token-layer') return layer;
      return tiles.get(Number(/data-tile="(\d+)"/.exec(selector)?.[1])) || null;
    },
  };
  const layer = {
    ownerDocument:doc, getBoundingClientRect:() => ({ ...rect(0), width:2000 }),
    querySelector:selector => nodes.get(/data-player="([^"]+)"/.exec(selector)?.[1]) || null,
    querySelectorAll:() => [...nodes.values()],
    appendChild:node => nodes.set(node.dataset.player,node),
  };
  const state = {
    players:[{ id:'p1', name:'ALICE', color:'#ff0000', pos:0, visualPos:0 }],
    phase:'playing',turnIndex:0,jail:{},
  };
  const arriving = [], stepping = [];
  let reduce = false;
  const controller = createBoardPieces({
    document:doc, state, faceHTML:(seat,index)=>`face:${seat.name}:${index}`, defaultStepMs:300, createWalkTimeline,
    gameTileCount:()=>40, jailTileIndex:()=>10, reducedMotion:()=>reduce,
    playArrivalCue:index=>arriving.push(index), playStep:()=>stepping.push('footstep'),
    defaultStackOffset, startTileStackOffset,
  });
  return { controller, state, nodes, tiles, arriving, stepping, setReduced:value => { reduce=value; } };
}

test('the plain piece layer keeps the real player markup, opt-in placement, and active seat', () => {
  const { controller, nodes, state } = pieceFixture();
  controller.placePieces();
  const piece = nodes.get('p1');
  assert.equal(piece.innerHTML,'face:ALICE:0');
  assert.equal(piece.title,'ALICE');
  assert.equal(piece.css.get('--piece-color'),'#ff0000');
  assert.equal(piece.classList.contains('is-active'),true);
  assert.equal(piece.css.get('--piece-x'),'30px');
  controller.setBoardPieceAppearance((node,seat,index) => { node.innerHTML = `${seat.name}:${index}`; });
  controller.configureLocalStartTilePlacement(count => (index,node) => ({
    x: count * 2 + index, y: -node.offsetWidth,
  }));
  controller.placePieces();
  assert.equal(piece.innerHTML,'ALICE:0');
  assert.equal(piece.css.get('--piece-x'),'32px');
  assert.equal(piece.css.get('--piece-y'),'-16px');

  state.players[0].spectating = true;
  controller.placePieces();
  assert.equal(nodes.has('p1'),false);
});

test('passing and prison have distinct anchors without changing the tile or seat', () => {
  const { controller, nodes, state, tiles } = pieceFixture();
  const seat = state.players[0];
  seat.pos = seat.visualPos = 10;
  tiles.get(10).querySelector = selector => ({
    getBoundingClientRect: () => ({ left:selector.includes('prison') ? 250 : 220,top:10,width:20,height:20 }),
  });
  controller.placePieces();
  const piece = nodes.get('p1');
  assert.equal(piece.css.get('--piece-x'),'230px');
  state.jail.p1 = 2;
  controller.placePieces();
  assert.equal(piece.css.get('--piece-x'),'260px');
  assert.equal(seat.pos,10);
});

test('cancelled walks complete once; reduced motion uses one arrival cue instead', async () => {
  const { controller,nodes,state,arriving,stepping,setReduced } = pieceFixture();
  controller.placePieces();
  const piece = nodes.get('p1');
  const promise = controller.startPieceWalk('p1',0,5);
  assert.equal(piece.classList.contains('is-moving'),true);
  controller.cancelPieceWalk('p1');
  controller.cancelPieceWalk('p1');
  assert.equal(await promise,undefined);
  assert.equal(piece.classList.contains('is-moving'),false);
  assert.equal(state.players[0].visualPos,0);

  setReduced(true);
  assert.deepEqual(await controller.startPieceWalk('p1',0,5),{motionSkipped:true});
  assert.deepEqual(arriving,[5]);
  assert.deepEqual(stepping,[]);
});
