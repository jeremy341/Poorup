export interface ThemeChoice {
  readonly id: string;
  readonly selected: boolean;
  readonly ariaLabel: string;
  readonly descriptionId: string;
  readonly image: string;
  readonly heading: string;
  readonly description: string;
  readonly soundtrack: string;
}

export interface ThemeChoicesModel {
  readonly options: readonly ThemeChoice[];
}

// Keep native radio semantics. The shared preferences controller still owns
// the delegated change/key events, confirming and persisting selection, and
// synchronizing checked/tabindex/aria state on the existing elements.
export function ThemeChoices({ options }: ThemeChoicesModel) {
  return options.map(({ id, selected, ariaLabel, descriptionId, image, heading, description, soundtrack }) =>
    <label key={id} className="theme-choice" data-theme-choice-label={id}>
      <input type="radio" name="poorup-theme" value={id} data-theme-choice={id}
        aria-checked={selected} aria-describedby={descriptionId} tabIndex={selected ? 0 : -1}
        defaultChecked={selected} aria-label={ariaLabel} />
      <span className="theme-choice-art"><img src={image} alt="" width="88" height="42" aria-hidden="true" /></span>
      <span className="theme-choice-copy"><span className="t-label f11 theme-choice-name">{heading}</span><span className="theme-choice-description" id={descriptionId}>{description}</span><span className="t-micro theme-choice-track">{soundtrack}</span></span>
    </label>,
  );
}
