import { Fragment } from 'react';

export interface ThemeTrackView {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly selected: boolean;
  readonly isMain: boolean;
}

export interface ThemeMusicView {
  readonly shortName: string;
  readonly name: string;
  readonly custom: boolean;
  readonly tracks: readonly ThemeTrackView[];
}

export interface ThemeMusicPanelModel extends ThemeMusicView {
  readonly revision: number;
}

function Track({ id, title, artist, selected, isMain }: ThemeTrackView) {
  const descriptionId = `theme-track-description-${id}`;
  return <label className="theme-track-choice" data-theme-track-choice="" data-theme-track-id={id}>
    <input type="radio" name="poorup-theme-track" value={id} aria-checked={selected} aria-describedby={descriptionId} defaultChecked={selected} />
    <span className="theme-track-mark" aria-hidden="true">{selected ? '●' : '○'}</span>
    <span className="theme-track-copy"><span className="t-label f12 g100">{title}</span><span className="t-micro ink-3" id={descriptionId}>{`${artist} · ${isMain ? 'AUTO THEME' : 'SECONDARY'}`}</span></span>
    <span className="t-micro theme-track-state">{selected ? 'ACTIVE' : 'READY'}</span>
  </label>;
}

// Native radios. The shared preferences controller keeps the delegated events
// and the selected-row marks, and repaints the panel after each change.
export function ThemeMusicPanel({ revision, shortName, name, custom, tracks }: ThemeMusicPanelModel) {
  return <Fragment key={revision}>
    <div className="theme-music-head">
      <div><span className="t-micro g400">PARLOR MUSIC</span><h3 className="t-section g100" id="theme-music-title">{`${shortName} soundtrack`}</h3></div>
      <span className="t-micro theme-music-mode" data-music-mode="">{custom ? 'CUSTOM' : 'AUTO THEME'}</span>
    </div>
    <p className="t-micro ink-3 theme-music-copy">Choose the approved track that follows this world. The global music control remains canonical.</p>
    <div className="theme-track-list" role="radiogroup" aria-label={`${name} soundtrack choices`}>
      {tracks.length
        ? tracks.map(track => <Track key={track.id} {...track} />)
        : <p className="t-body ink-2 theme-track-empty">{`No approved soundtrack is available for ${shortName} yet.`}</p>}
    </div>
  </Fragment>;
}
