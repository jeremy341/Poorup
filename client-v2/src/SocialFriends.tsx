import type { PixelFace as PixelFaceModel } from './contracts';
import { PixelFace } from './PixelFace';

interface SocialFriendRow {
  readonly id: string;
  readonly name: string;
  readonly line: string;
  readonly face: PixelFaceModel;
}

export interface SocialFriendsModel {
  readonly emptyMessage: string | null;
  readonly rows: readonly SocialFriendRow[];
}

export function SocialFriends({ emptyMessage, rows }: SocialFriendsModel) {
  if (emptyMessage) return <p className="t-body ink-3 social-empty">{emptyMessage}</p>;
  return <>{rows.map(({ id, name, line, face }, index) => (
    <div className="social-player-row" key={`${id}:${index}`}>
      <div className="social-player-avatar"><PixelFace {...face} /></div>
      <div className="social-player-main">
        <strong className="t-label f12 g100">{name}</strong>
        <span className="t-micro ink-3">{line}</span>
      </div>
      <button className="btn-dark social-player-open" type="button" data-social-player={id}>
        <span className="t-label f11">VIEW</span>
      </button>
    </div>
  ))}</>;
}
