import { Fragment } from 'react';
import { PixelFace } from './PixelFace';
import type { SetupActiveDesignModel } from './desktop/lobbySetup.js';

export type { SetupActiveDesignModel } from './desktop/lobbySetup.js';

export function SetupActiveDesign({ revision, avatar, sourceLabel, different, textColor, name, note }: SetupActiveDesignModel) {
  // The card is a live region: replacing its nodes on each paint keeps the
  // announcement the markup rewrite produced.
  return <Fragment key={revision}>
    <div className="setup-active-avatar"><PixelFace {...avatar} /></div>
    <div className="setup-active-copy">
      <span className={'t-micro ' + (different ? 'g400' : 'green')}>{sourceLabel}</span>
      <strong className="t-label f14 setup-active-name" style={{ color: textColor }}>{name}</strong>
      <span className="t-micro ink-3">{note}</span>
    </div>
  </Fragment>;
}
