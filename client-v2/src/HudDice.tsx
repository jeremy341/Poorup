import { useLayoutEffect, useState } from 'react';
import type { HudDiceModel } from './contracts';

const FACE_TICK_MS = 80;
function rollOtherFace(previous: number) {
  return ((previous + Math.floor(Math.random() * 5)) % 6) + 1;
}

export function HudDice({ faces, pips, animateFaces, waiting }: HudDiceModel) {
  const [cosmeticFaces, setCosmeticFaces] = useState<[number, number]>([1, 1]);
  useLayoutEffect(() => {
    if (!animateFaces) return;
    setCosmeticFaces([rollOtherFace(1), rollOtherFace(1)]);
    const timer = window.setInterval(() => {
      setCosmeticFaces(([first, second]) => [rollOtherFace(first), rollOtherFace(second)]);
    }, FACE_TICK_MS);
    return () => window.clearInterval(timer);
  }, [animateFaces]);
  if (waiting) return [0, 1].map(index => <div key={index} className="die-blank" role="img" aria-label="Die: not rolled yet">-</div>);
  return (animateFaces ? cosmeticFaces : faces).map((value, index) => {
    const cells = pips[value] ?? pips[1] ?? [];
    const label = animateFaces ? 'Die: rolling' : `Die: ${pips[value] ? value : 1}`;
    return <div key={index} className={animateFaces ? 'die dice-rolling' : 'die'} role="img" aria-label={label}>
      {Array.from({ length: 9 }, (_, i) => <span key={i} className={cells.some(([x, y]) => x === i % 3 && y === Math.floor(i / 3)) ? 'on' : ''} />)}
    </div>;
  });
}
