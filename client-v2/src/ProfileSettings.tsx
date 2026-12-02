import type { PixelFace as Face } from './contracts';
import { PixelFace } from './PixelFace';

export interface AccountEditFieldModel {
  readonly kind: 'username' | 'displayName';
  readonly value: string;
}

function seedNativeValue(value: string) {
  // Set the HTML default without first assigning the live value. React's normal
  // defaultValue mount assigns both, moving WebKit's initial selection.
  return (input: HTMLInputElement | null) => {
    if (input) input.defaultValue = value;
  };
}

// The native form still owns validation, focus, FormData and submission.
// Username remains read-only and deliberately has no form name.
export function AccountEditField({ kind, value }: AccountEditFieldModel) {
  if (kind === 'username') return <>
    <span className="t-label f12 g-muted">Username</span>
    <input className="field" id="account-username-input" ref={seedNativeValue(value)} readOnly aria-readonly="true" />
  </>;
  return <>
    <span className="t-label f12 g-muted">Display Name</span>
    <input className="field" id="account-display-input" name="displayName" maxLength={18} autoComplete="nickname"
      required placeholder="Marlowe" ref={seedNativeValue(value)} />
  </>;
}

export interface ProfileSwatchesModel {
  readonly kind: 'token' | 'ink';
  readonly colors: readonly { readonly color: string; readonly active: boolean }[];
  readonly redraw: number;
}

export function ProfileSwatches({ kind, colors, redraw }: ProfileSwatchesModel) {
  const token = kind === 'token';
  const base = token ? 'profile-swatch' : 'face-swatch';
  return colors.map(({ color, active }) => <button key={`${redraw}:${color}`} type="button"
    className={base + (active ? ' is-active' : '')} style={{ background: color }}
    data-color={token ? color : undefined} data-ink={token ? undefined : color}
    title={color} aria-label={`${token ? 'Player' : 'Paint'} color ${color}`} aria-pressed={active} />);
}

export interface ProfileAppearanceModel {
  readonly face: Face;
  readonly name: string;
  readonly color: string;
}

export function ProfileAppearance({ face, name, color }: ProfileAppearanceModel) {
  return <>
    <div className="profile-preview-av" id="profile-preview-av"><PixelFace {...face} /></div>
    <div className="profile-preview-info">
      <div className="profile-library-name-row">
        <span className="profile-library-name-chip" id="profile-preview-chip" style={{ background: color }} aria-hidden="true" />
        <span className="t-label f13" id="profile-preview-name">{name}</span>
      </div>
      <div className="t-micro ink-3">$1,500 · seat preview</div>
    </div>
  </>;
}
