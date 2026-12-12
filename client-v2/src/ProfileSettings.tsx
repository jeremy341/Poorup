import { PixelFace } from './PixelFace';
import { faceCellLabel, profileLibraryTileClass, profileLibraryTileLabel } from './desktop/profileDesigns.js';
import type { ProfileAppearanceModel, ProfileSwatchesModel, ProfileLibraryModel, ProfileFaceCanvasModel } from './desktop/profileDesigns.js';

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

export function ProfileSwatches({ kind, colors, redraw }: ProfileSwatchesModel) {
  const token = kind === 'token';
  const base = token ? 'profile-swatch' : 'face-swatch';
  return colors.map(({ color, active }) => <button key={`${redraw}:${color}`} type="button"
    className={base + (active ? ' is-active' : '')} style={{ background: color }}
    data-color={token ? color : undefined} data-ink={token ? undefined : color}
    title={color} aria-label={`${token ? 'Player' : 'Paint'} color ${color}`} aria-pressed={active} />);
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

export function ProfileDesignLibrary({ tiles }: ProfileLibraryModel) {
  if (!tiles.length) return <p className="profile-library-empty">No custom designs yet. Press <strong style={{ color: 'var(--gold-300)' }}>+ NEW DESIGN</strong> to draw your first player.</p>;
  return tiles.map(tile => {
    const info = <>
      <span className="profile-library-tile-avatar"><PixelFace {...tile.face} /></span>
      <span className="profile-library-tile-info">
        <span className="profile-library-name-row">
          <span className="profile-library-name-chip" style={{ background: tile.color }} aria-hidden="true" />
          <span className="t-label profile-library-tile-name">{tile.name}</span>
        </span>
        <span className={'t-micro ' + (tile.draft ? 'g400' : 'ink-3')}>{profileLibraryTileLabel(tile)}</span>
      </span>
    </>;
    return <div key={tile.id} className={profileLibraryTileClass(tile)}>
      {tile.draft
        ? <div className="profile-library-tile-select profile-library-tile-draft" aria-label="Unsaved design preview">{info}</div>
        : <button className="profile-library-tile-select" type="button" data-profile-select={tile.id} aria-pressed={tile.selected}>{info}</button>}
      <div className="profile-library-tile-actions">
        {tile.draft
          ? <span className="t-micro g400 profile-library-draft-badge">DRAFT</span>
          : <>
            <button type="button" className="btn-dark" data-profile-edit={tile.id}><span className="t-label">EDIT</span></button>
            <button type="button" className="btn-dark profile-library-delete" data-profile-delete={tile.id}><span className="t-label">DELETE</span></button>
          </>}
      </div>
    </div>;
  });
}

export function ProfileFaceCanvas({ cells }: ProfileFaceCanvasModel) {
  return cells.map(cell => <button key={`${cell.x}:${cell.y}`} type="button" className="face-cell" tabIndex={cell.tabIndex}
    data-x={cell.x} data-y={cell.y} style={cell.fill ? { backgroundColor: String(cell.fill), backgroundImage: 'none' } : undefined}
    aria-label={faceCellLabel(cell)} />);
}
