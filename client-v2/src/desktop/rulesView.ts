// Browser Rules book projection and initial anchor restoration. The immutable
// editorial data and public no-JavaScript page remain their own sources.
interface RulesSection {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
}

interface RulesIndexItem {
  readonly id: string;
  readonly label: string;
  readonly number: string;
}

interface RulesTurnButton {
  readonly id: string;
  readonly label: string;
  readonly disabled: boolean;
}

interface RulesTurnMarkup extends Omit<RulesTurnButton, "disabled"> {
  readonly disabled: "" | "disabled";
}

interface ActiveChapter {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly number: string;
  readonly boardNote: string | null;
  /** Version-controlled book HTML only, never player, board or URL input. */
  readonly officialRulesHtml: string;
}

export interface RulesPageModel {
  readonly core: readonly RulesIndexItem[];
  readonly more: readonly RulesIndexItem[];
  readonly indexExpanded: boolean;
  readonly chapter: ActiveChapter | null;
  readonly previous: RulesTurnButton;
  readonly next: RulesTurnButton;
}

interface RulesState {
  rulesSection?: string | null;
  readonly rulesIndexExpanded?: boolean;
  readonly boardVariant?: string | null;
  readonly ruleset?: { readonly boardVariant?: string | null } | null;
}

interface RulesViewHost {
  readonly state: RulesState;
  readonly sections: readonly RulesSection[];
  findRoot(selector: string): HTMLElement | null;
  findAnchor(id: string): HTMLElement | null;
  escape(value: unknown): string;
  getLocation(): Pick<Location, "pathname" | "hash"> | undefined;
  nextFrame(callback: () => void): void;
  hasRulesBook(): boolean;
  renderRulesBook(root: HTMLElement, model: RulesPageModel): void;
  hydrateSprites(root: HTMLElement): void;
}

export function createRulesView({
  state, sections: RULES_SECTIONS, findRoot, findAnchor, escape: esc, getLocation, nextFrame,
  hasRulesBook, renderRulesBook, hydrateSprites,
}: RulesViewHost) {
  function rulesSectionById(id?: string | null) {
    return RULES_SECTIONS.find((section) => section.id === id) || RULES_SECTIONS[0];
  }

  function previousSection(activeIndex: number) {
    if (activeIndex <= 0) return null;
    return RULES_SECTIONS[activeIndex - 1];
  }

  function nextSection(activeIndex: number) {
    const last = RULES_SECTIONS.length - 1;
    if (activeIndex < 0) return null;
    if (activeIndex >= last) return null;
    return RULES_SECTIONS[activeIndex + 1];
  }

  function rulesPrevNav(previous: RulesSection | null | undefined): RulesTurnMarkup {
    const id = previous?.id || "";
    const disabled = previous ? "" : "disabled";
    const label = previous ? `PREVIOUS · ${previous.label}` : "FIRST CHAPTER";
    return { id, disabled, label };
  }

  function rulesNextNav(next: RulesSection | null | undefined): RulesTurnMarkup {
    const id = next?.id || "";
    const disabled = next ? "" : "disabled";
    const label = next ? `NEXT · ${next.label}` : "LAST CHAPTER";
    return { id, disabled, label };
  }

  // Every chapter stays in the DOM while only the active one is shown, so the
  // client renderer keeps the whole crawlable rules book and its #rules-* anchors.
  // The inactive chapters wait in one hidden block with their own heading and
  // summary; the active chapter keeps the visible page heading and its content is
  // not wrapped, so the reading layout is unchanged.
  function rulesBookExtraHTML(active?: RulesSection) {
    const sections = RULES_SECTIONS
      .filter((section) => section.id !== active?.id)
      .map((section) => `<section class="rules-book-section" id="rules-${section.id}" aria-labelledby="rules-${section.id}-heading"><h2 class="t-section g100" id="rules-${section.id}-heading">${section.title}</h2><p class="t-body ink-2 rules-article-summary">${section.summary}</p>${section.content}</section>`)
      .join("");
    return sections ? `<div class="rules-book-extra is-hidden">${sections}</div>` : "";
  }

  function activeBoardNote(active?: RulesSection) {
    if (active?.id !== "board-tiles") return null;
    const variant = state.ruleset?.boardVariant || state.boardVariant || "standard-40";
    const specs = variant === "metro-52" ? "52 SPACES · 13 PER SIDE · CORNERS 0/13/26/39 · UP TO 6 PLAYERS" : "40 SPACES · 10 PER SIDE · CORNERS 0/10/20/30 · 2–4 PLAYERS";
    return String(variant).toUpperCase() + " · " + specs;
  }

  function rulesArticleHTML(active: RulesSection, activeIndex: number, prevNav: RulesTurnMarkup, nextNav: RulesTurnMarkup) {
    const note = activeBoardNote(active);
    const activeContract = note ? `<div class="rules-inline-note"><span class="t-micro g400">ACTIVE BOARD</span><span class="t-body ink-2">${esc(note)}</span></div>` : "";
    return `<article class="rules-book-page noise" aria-labelledby="rules-book-page-heading"><div class="rules-book-page-scroll thin-scroll" id="rules-book-page-scroll"><span id="rules-${active.id}"></span><div class="rules-article-head"><div><h2 class="t-section g100" id="rules-book-page-heading" tabindex="-1">${active.title}</h2><p class="t-body ink-2 rules-article-summary">${active.summary}</p></div></div>${activeContract}<div class="rules-article-body">${active.content}${rulesBookExtraHTML(active)}</div></div><footer class="rules-book-page-footer"><button class="btn-dark rules-page-turn" type="button" data-rules-section="${prevNav.id}" ${prevNav.disabled}><span aria-hidden="true">‹</span><span class="t-label f11">${prevNav.label}</span></button><span class="t-micro ink-3">${String(activeIndex + 1).padStart(2, "0")} / ${String(RULES_SECTIONS.length).padStart(2, "0")}</span><button class="btn-dark rules-page-turn" type="button" data-rules-section="${nextNav.id}" ${nextNav.disabled}><span aria-hidden="true">›</span><span class="t-label f11">${nextNav.label}</span></button></footer></article>`;
  }

  function rulesEmptyArticleHTML() {
    return `<article class="rules-book-page"><div class="rules-book-page-scroll"><div class="rules-empty"><span class="t-micro g400">NO MATCH IN THIS MANUAL</span><strong class="t-label f13 g100">Try another phrase.</strong></div></div></article>`;
  }

  // Chapters most players need are always listed; the optional systems sit behind one fold.
  const MORE_SECTION_IDS = new Set(["support-spaces", "cards", "prison-vacation", "wallet-items", "loans", "global-events", "casino-market", "bots", "social-profile", "achievements", "lobby-settings", "reconnect-accessibility", "rulesets-market"]);

  // Only static, version-controlled rulesSections content enters officialRulesHtml.
  // The board variant and requested chapter never enter that HTML string.
  const RULES_INDEX = RULES_SECTIONS.map(({ id, label }, i) => ({ id, label, number: String(i + 1).padStart(2, "0") }));
  const CORE_INDEX = RULES_INDEX.filter(({ id }) => !MORE_SECTION_IDS.has(id));
  const MORE_INDEX = RULES_INDEX.filter(({ id }) => MORE_SECTION_IDS.has(id));

  function rulesPageModel(active: RulesSection | undefined, index: number, indexExpanded: boolean, previous: RulesTurnMarkup, next: RulesTurnMarkup): RulesPageModel {
    return {
      core: CORE_INDEX, more: MORE_INDEX, indexExpanded,
      chapter: active ? {
        id: active.id, title: active.title, summary: active.summary, number: String(index + 1).padStart(2, "0"),
        boardNote: activeBoardNote(active), officialRulesHtml: active.content + rulesBookExtraHTML(active),
      } : null,
      previous: { ...previous, disabled: Boolean(previous.disabled) },
      next: { ...next, disabled: Boolean(next.disabled) },
    };
  }

  function rulesIndexLinkHTML(section: RulesSection, index: number, active?: RulesSection) {
    const current = section.id === active?.id ? ` aria-current="page"` : "";
    return `<button class="rules-index-link${indexLinkClasses(section, active)}" type="button" data-rules-section="${section.id}"${current}><span class="rules-index-number">${String(index + 1).padStart(2, "0")}</span><span>${section.label}</span></button>`;
  }

  function rulesIndexLinksHTML(active?: RulesSection) {
    const core: string[] = [];
    const more: string[] = [];
    RULES_SECTIONS.forEach((section, index) => {
      (MORE_SECTION_IDS.has(section.id) ? more : core).push(rulesIndexLinkHTML(section, index, active));
    });
    const open = active && MORE_SECTION_IDS.has(active.id);
    return `${core.join("")}<details class="rules-more"${open ? " open" : ""}><summary class="t-label f11">MORE SYSTEMS · ${more.length}</summary>${more.join("")}</details>`;
  }

  function indexLinkClasses(section: RulesSection, active?: RulesSection) {
    const selected = section.id === active?.id ? " is-active" : "";
    return selected;
  }

  // Replacing the server-rendered, crawlable book after an async React boot can
  // discard the browser's initial #rules-* jump. Only restore an actual initial
  // document fragment, on the reader's own scroller: normal chapter turns keep
  // their existing scroll/focus behavior, and no document/outer view is moved.
  function preserveInitialRulesFragment(root: HTMLElement, id: string) {
    nextFrame(() => nextFrame(() => {
      if (getLocation()?.hash !== "#rules-" + id || state.rulesSection !== id || state.rulesIndexExpanded) return;
      const scroller = root.querySelector<HTMLElement>("#rules-book-page-scroll");
      const anchor = findAnchor("rules-" + id);
      if (!scroller || !anchor || !scroller.contains(anchor)) return;
      scroller.scrollTop += anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    }));
  }

  function renderRulesBookSurface({ root, active, activeIndex, indexExpanded, prevNav, nextNav }: {
    readonly root: HTMLElement;
    readonly active: RulesSection | undefined;
    readonly activeIndex: number;
    readonly indexExpanded: boolean;
    readonly prevNav: RulesTurnMarkup;
    readonly nextNav: RulesTurnMarkup;
  }) {
    const location = getLocation();
    const initialHash = active && location?.pathname === "/rules"
      && location.hash === "#rules-" + active.id && root.querySelector(".rules-book-page-head");
    renderRulesBook(root, rulesPageModel(active, activeIndex, indexExpanded, prevNav, nextNav));
    hydrateSprites(root);
    if (initialHash && active) preserveInitialRulesFragment(root, active.id);
  }

  function renderRulesSurface(target = "#rules-page-content") {
    const root = findRoot(target);
    if (!root) return;
    const requested = rulesSectionById(state.rulesSection);
    const active = requested || RULES_SECTIONS[0];
    if (active) state.rulesSection = active.id;
    const activeIndex = active ? RULES_SECTIONS.findIndex((section) => section.id === active.id) : -1;
    const previous = previousSection(activeIndex);
    const next = nextSection(activeIndex);
    const prevNav = rulesPrevNav(previous);
    const nextNav = rulesNextNav(next);
    const indexExpanded = state.rulesIndexExpanded === true;
    if (hasRulesBook()) {
      renderRulesBookSurface({ root, active, activeIndex, indexExpanded, prevNav, nextNav });
      return;
    }
    const article = active ? rulesArticleHTML(active, activeIndex, prevNav, nextNav) : rulesEmptyArticleHTML();
    root.innerHTML = `<div class="rules-shell">
      <div class="rules-intro panel noise">
        <div class="rules-intro-icon"><img src="/assets/rules-book.svg" alt="" width="36" height="36"></div>
        <div class="rules-intro-copy"><h1 class="t-section g100" id="rules-page-title">How to play Poorup</h1><p class="t-body ink-2">Plain rules, one short chapter at a time.</p></div>
        <div class="rules-toolbar"><span class="t-micro ink-3">${RULES_SECTIONS.length} CHAPTERS</span></div>
      </div>
      <div class="rules-book-spread">
        <aside class="rules-index panel noise${indexExpanded ? " is-index-open" : ""}" aria-label="Rules sections"><div class="rules-index-head"><span class="t-micro g400">CONTENTS</span><button class="btn-dark rules-chapters-toggle" type="button" data-rules-chapters-toggle aria-controls="rules-index-nav" aria-expanded="${indexExpanded}"><span class="t-label f11">${indexExpanded ? "CLOSE CHAPTERS" : "CHAPTERS"}</span><span class="t-micro ink-3">${RULES_SECTIONS.length}</span></button></div><nav class="rules-index-nav" id="rules-index-nav" aria-label="Rules chapters">${rulesIndexLinksHTML(active)}</nav></aside>
        ${article}
      </div>
    </div>`;
    hydrateSprites(root);
  }

  return { rulesSectionById, renderRulesSurface };
}
