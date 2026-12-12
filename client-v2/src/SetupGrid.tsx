import type { SetupGridModel } from './contracts';
import { PixelFace } from './PixelFace';

export function SetupGrid({ choices, onSelect }: SetupGridModel) {
  if (choices.length === 0) return <p className="setup-empty-custom">No custom designs yet. Create one from the home screen, then pick it here.</p>;

  return choices.map(choice => <button key={choice.id} type="button" className={`setup-option${choice.custom ? ' setup-option-profile' : ''}${choice.active ? ' is-active' : ''}${choice.taken ? ' is-taken' : ''}`} data-app={choice.id} disabled={choice.taken} aria-disabled={choice.taken ? true : undefined} title={choice.taken ? 'This icon is taken at the table' : undefined} onClick={() => onSelect(choice.id)}>
    <div className="setup-avatar"><PixelFace {...choice.avatar} /></div>
    <div>
      <div className="t-label f13" style={{ color: choice.color }}>{choice.name}</div>
      <div className="t-micro ink-3 setup-state">{choice.status}</div>
    </div>
  </button>);
}
