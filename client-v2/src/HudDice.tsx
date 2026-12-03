import { useLayoutEffect, useState } from 'react';
import type { HudDiceModel } from './contracts';

import { DICE_FACE_TICK_MS, isDiePip, nextRollingFace } from './gameplay/hudView';

export function HudDice({ faces, pips, animateFaces, waiting }: HudDiceModel) {
  const [cosmeticFaces, setCosmeticFaces] = useState<[number, number]>([1, 1]);
  useLayoutEffect(() => {
    if (!animateFaces) return;
    setCosmeticFaces([nextRollingFace(1), nextRollingFace(1)]);
    const timer = window.setInterval(() => {
      setCosmeticFaces(([first, second]) => [nextRollingFace(first), nextRollingFace(second)]);
    }, DICE_FACE_TICK_MS);
    return () => window.clearInterval(timer);
  }, [animateFaces]);
  if (waiting) return [0, 1].map(index => <div key={index} className="die-blank" role="img" aria-label="Die: not rolled yet">-</div>);
  return (animateFaces ? cosmeticFaces : faces).map((value, index) => {
    const cells = pips[value] ?? pips[1] ?? [];
    const label = animateFaces ? 'Die: rolling' : `Die: ${pips[value] ? value : 1}`;
    return <div key={index} className={animateFaces ? 'die dice-rolling' : 'die'} role="img" aria-label={label}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={isDiePip(cells, i) ? 'on' : ''} />)}
    </div>;
  });
}
