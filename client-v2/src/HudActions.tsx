import type { HudActionsModel } from './contracts';

const variant = (extra: string, shown: boolean) => `btn-dark hud-jail-action${extra}${shown ? '' : ' is-hidden'}`;

export function HudActions({ primary, jailFine, jailCard, flight, otherDisabled, onPrimary, onPayFine, onUseCard, onFlight }: HudActionsModel) {
  return <>
    <div className="hud-jail-actions">
      <button className={variant('', jailFine)} id="pay-jail-fine" type="button" disabled={otherDisabled} onClick={onPayFine}><span className="t-label f11">PAY $50 TO LEAVE JAIL</span></button>
      <button className={variant('', jailCard)} id="use-jail-free" type="button" disabled={otherDisabled} onClick={onUseCard}><span className="t-label f11">USE GET OUT OF PRISON CARD</span></button>
      <button className={variant(' hud-fly-action', flight)} id="open-flight-desk" type="button" aria-haspopup="dialog" aria-controls="flight-modal" disabled={otherDisabled} onClick={event => onFlight(event.currentTarget)}><span className="t-label f11">FLY FROM HERE</span></button>
    </div>
    <button className="cta-red hud-roll noise" id="roll-btn" disabled={primary.disabled} onClick={onPrimary}>
      <span data-sprite="dice" data-size="4" />
      <span className="cta-text" id="roll-label">{primary.label}</span>
    </button>
  </>;
}
