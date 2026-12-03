import assert from 'node:assert/strict';
import test from 'node:test';
import { PARLOR_PATROL_ENABLED, syncParlorPatrolAvailability } from '../../public/clientParlorPatrolFlag.js';
import { PLAYER_RAIL_MARKS } from '../../public/playerRailMarks.js';
import { spriteHTML } from '../../public/clientSprites.js';
import { PARLOR_PATROL_ENABLED as serverPatrolEnabled } from '../../server/accountStore.js';

test('the same Patrol flag ships off on both sides and only hides marked elements', () => {
  assert.equal(PARLOR_PATROL_ENABLED, false);
  assert.equal(PARLOR_PATROL_ENABLED, serverPatrolEnabled);
  const marked = [{ hidden: false }, { hidden: true }];
  const other = { hidden: false };
  const selectors = [];
  const root = { querySelectorAll(selector) {
    selectors.push(selector);
    return selector === '[data-parlor-patrol]' ? marked : [other];
  } };
  assert.equal(syncParlorPatrolAvailability(root), undefined);
  assert.deepEqual(selectors, ['[data-parlor-patrol]']);
  assert.deepEqual(marked, [{ hidden: true }, { hidden: true }]);
  assert.equal(other.hidden, false);
});

test('the shared rail arrow and crown keep their exact frozen cells and existing sprite markup', () => {
  assert.deepEqual(PLAYER_RAIL_MARKS, {
    arrow: ['..1..', '..11.', '11111', '..11.', '..1..'],
    crown: ['1.1.1', '11111', '11111'],
    fill: 'var(--theme-crown,#c88f2e)',
  });
  assert.ok(Object.isFrozen(PLAYER_RAIL_MARKS));
  for (const mark of ['arrow', 'crown']) {
    const rows = PLAYER_RAIL_MARKS[mark];
    assert.ok(Object.isFrozen(rows));
    const svg = spriteHTML(mark, 2);
    assert.ok(svg.startsWith(`<svg width="10" height="${rows.length * 2}" viewBox="0 0 5 ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">`));
    const expectedCells = rows.flatMap((row, y) => Array.from(row).flatMap((value, x) => value === '1' ? [[x,y]] : []));
    const cells = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="([^"]+)"\/>/g)];
    assert.deepEqual(cells.map(([,x,y]) => [Number(x), Number(y)]), expectedCells);
    assert.ok(cells.every(([, , , fill]) => fill === PLAYER_RAIL_MARKS.fill));
  }
});
