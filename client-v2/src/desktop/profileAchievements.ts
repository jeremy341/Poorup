// Display state only. The existing account/guest paths remain the authority
// for granting unlocks, recording them, and loading the catalog.
import { formatStatDate } from "./profileStatistics.js";

const CATEGORIES = ["all", "visible", "global", "social", "secret", "minigame"] as const;
const DATES = ["all", "recent", "month", "newest", "oldest"] as const;
const RARITIES = ["all", "common", "uncommon", "rare", "epic", "legendary", "mythical"] as const;
type Category = typeof CATEGORIES[number];
type DateFilter = typeof DATES[number];
type Rarity = typeof RARITIES[number];
type AchievementDefinition = {
  readonly id: string;
  readonly category: Exclude<Category, "all">;
  readonly title: string;
  readonly short: string;
  readonly detail: string;
  readonly rarity: Uppercase<Exclude<Rarity, "all">>;
} & ({ readonly secret: true; readonly clue: string } | { readonly secret?: false });

type AchievementDate = string | null;
interface AchievementDisplayState {
  readonly account?: { readonly account?: object | null } | null;
  readonly profileSubject?: { readonly unlockedIds: ReadonlySet<string> } | null;
  readonly unlockedAchievements: ReadonlySet<string>;
  readonly achievementRecords?: ReadonlyMap<string, AchievementDate> | null;
  achievementFilter: Category;
  achievementDateFilter: DateFilter;
  achievementRarityFilter: Rarity;
}

export interface AchievementCardModel {
  readonly id: string;
  readonly category: string;
  readonly rarity: AchievementDefinition["rarity"];
  readonly rarityClass: string;
  readonly cardClass: string;
  readonly iconHref: string;
  readonly title: string;
  readonly short: string;
  readonly accessibleName: string;
  readonly provenance: string;
}

export interface AchievementCardsModel {
  readonly cards: readonly AchievementCardModel[];
  readonly emptyMessage: string;
}

export interface AchievementDetailsModel {
  readonly category: string;
  readonly rarity: AchievementDefinition["rarity"];
  readonly rarityClass: string;
  readonly iconClass: string;
  readonly iconHref: string;
  readonly accent: string;
  readonly title: string;
  readonly copy: string;
  readonly status: "UNLOCKED" | "HIDDEN" | "LOCKED";
  readonly note: string;
}

interface Slots {
  readonly achievements: AchievementCardsModel;
  readonly achievementDetails: AchievementDetailsModel;
}
interface AchievementDisplayHost {
  readonly state: AchievementDisplayState;
  readonly catalog: readonly AchievementDefinition[];
  readonly patrolEnabled: boolean;
  getDocument(): Document;
  now(): number;
  escape(value: unknown): string;
  iconHref(id: string): string;
  iconHTML(id: string): string;
  renderClientSlot<K extends keyof Slots>(slot: K, root: HTMLElement, model: Slots[K]): boolean;
  setSurfaceReturnFocus(trigger: HTMLElement): void;
  openSurface(selector: string, focus: string, options: { trigger: HTMLElement | null }): void;
  closeSurface(selector: string): void;
}

const NO_ACHIEVEMENTS = "NO ACHIEVEMENTS IN THIS FILTER.";
const MODAL = "#achievement-modal";
const CLOSE = "#achievement-detail-close";

function isOption<T extends string>(choices: readonly T[], value: string): value is T {
  return choices.some(choice => choice === value);
}

function unlockedStateLabel(unlocked: boolean, hidden: boolean) {
  return unlocked ? "UNLOCKED" : hidden ? "HIDDEN" : "LOCKED";
}

function achievementAccent(category: AchievementDefinition["category"]) {
  if (category === "global") return "#d74438";
  if (category === "social") return "#286ea1";
  if (category === "minigame") return "#35a653";
  return "#d9a62f";
}

function achievementDetailNote(unlocked: boolean, hidden: boolean, recordedAt?: AchievementDate) {
  if (unlocked) return recordedAt ? `RECORDED · ${formatStatDate(recordedAt)}` : "RECORDED IN YOUR PARLOR LOG";
  return hidden ? "UNLOCK CONDITION HIDDEN" : "KEEP PLAYING TO UNLOCK";
}

export function createProfileAchievements(host: AchievementDisplayHost) {
  const { state, catalog, escape: esc, iconHref, iconHTML, patrolEnabled } = host;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);

  function listedAchievements(unlocked: ReadonlySet<string>) {
    // When Patrol is disabled, leave badges already earned in the collection.
    return catalog.filter(achievement => patrolEnabled || achievement.category !== "minigame" || unlocked.has(achievement.id));
  }

  function recordedMs(id: string) {
    return Date.parse(state.achievementRecords?.get(id) || "");
  }

  function dateFiltered(visible: readonly AchievementDefinition[], filter: DateFilter, now: number) {
    if (filter === "recent" || filter === "month") {
      const windowMs = (filter === "recent" ? 7 : 30) * 24 * 60 * 60 * 1000;
      return visible.filter(({ id }) => {
        const recorded = recordedMs(id);
        return Number.isFinite(recorded) && now - recorded <= windowMs;
      });
    }
    if (filter === "newest" || filter === "oldest") {
      const floor = filter === "newest" ? 0 : Number.MAX_SAFE_INTEGER;
      return [...visible].sort((a, b) => {
        const aDate = recordedMs(a.id) || floor;
        const bDate = recordedMs(b.id) || floor;
        return filter === "newest" ? bDate - aDate : aDate - bDate;
      });
    }
    return visible;
  }

  function achievementProvenance(achievement: AchievementDefinition, unlocked: boolean) {
    if (!unlocked || achievement.category !== "minigame") return "";
    return state.account?.account ? "MAY INCLUDE LEGACY OR LOCAL UNLOCKS" : "LOCAL UNLOCK";
  }

  // This whitelist never passes the account, subject, unlock condition,
  // clue, or exact recorded timestamp into a grid renderer.
  function achievementCardModel(achievement: AchievementDefinition, unlocked: boolean): AchievementCardModel {
    const hidden = Boolean(achievement.secret && !unlocked);
    const title = hidden ? "SECRET ACHIEVEMENT" : achievement.title;
    const short = hidden ? "A hidden parlor record" : achievement.short;
    const stateLabel = unlockedStateLabel(unlocked, hidden);
    const provenance = achievementProvenance(achievement, unlocked);
    const { id, rarity } = achievement;
    const rarityClass = "rarity-" + rarity.toLowerCase();
    return {
      id, rarity, rarityClass, title, short, provenance,
      iconHref: iconHref(id), category: achievement.category.toUpperCase(),
      cardClass: `achievement-card ${rarityClass}${unlocked ? " is-unlocked" : ""}${hidden ? " is-secret" : ""}`,
      accessibleName: `${title}, ${stateLabel}.${provenance ? ` ${provenance}.` : ""} Open details.`,
    };
  }

  function collectionModel() {
    // A computer's card grid reads the computer's own unlocks. Date filters
    // and the detail dialog keep the existing current-viewer record source.
    const unlocked = state.profileSubject?.unlockedIds ?? state.unlockedAchievements;
    const listed = listedAchievements(unlocked);
    const category = state.achievementFilter;
    const rarity = state.achievementRarityFilter;
    const visible = listed.filter(achievement => (
      (category === "all" || achievement.category === category || (category === "secret" && achievement.secret))
      && (rarity === "all" || achievement.rarity.toLowerCase() === rarity)
    ));
    const cards = dateFiltered(visible, state.achievementDateFilter, host.now()).map(achievement => achievementCardModel(achievement, unlocked.has(achievement.id)));
    return {
      count: `${catalog.filter(achievement => unlocked.has(achievement.id)).length}/${listed.length}`,
      total: listed.length,
      grid: { cards, emptyMessage: NO_ACHIEVEMENTS } satisfies AchievementCardsModel,
    };
  }

  function achievementCardHTML(card: AchievementCardModel) {
    return `<button class="${card.cardClass}" type="button" data-achievement-id="${esc(card.id)}" aria-haspopup="dialog" aria-label="${esc(card.accessibleName)}"><span class="achievement-icon-wrap">${iconHTML(card.id)}</span><span class="achievement-card-main"><span class="achievement-card-top"><span class="t-micro achievement-category">${card.category}</span><span class="t-micro achievement-rarity ${card.rarityClass}">${card.rarity}</span></span><strong class="t-label f13 achievement-title">${esc(card.title)}</strong><span class="t-micro ink-3 achievement-short">${esc(card.short)}</span>${card.provenance ? `<span class="t-micro ink-3">${esc(card.provenance)}</span>` : ""}</span></button>`;
  }

  function renderAchievements() {
    const root = $("#achievements-grid");
    if (!root) return;
    const { count, total, grid } = collectionModel();
    const document = host.getDocument();
    root.setAttribute("aria-label", "Achievement collection, " + total + " items");
    $("#profile-achievement-count")?.replaceChildren(document.createTextNode(count));
    $("#achievements-progress-value")?.replaceChildren(document.createTextNode(count));
    document.querySelectorAll<HTMLButtonElement>("#achievements-filters [data-achievement-filter]").forEach((button) => {
      const active = button.dataset.achievementFilter === state.achievementFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    const dateSelect = $<HTMLSelectElement>("#achievement-date-filter");
    const raritySelect = $<HTMLSelectElement>("#achievement-rarity-filter");
    if (dateSelect) dateSelect.value = state.achievementDateFilter;
    if (raritySelect) raritySelect.value = state.achievementRarityFilter;
    if (host.renderClientSlot("achievements", root, grid)) return;
    root.innerHTML = grid.cards.length ? grid.cards.map(achievementCardHTML).join("") : `<p class="t-body ink-3 achievements-empty">${grid.emptyMessage}</p>`;
  }

  function achievementDetailModel(achievement: AchievementDefinition, unlocked: boolean): AchievementDetailsModel {
    const hidden = achievement.secret === true && !unlocked;
    const rarityClass = "rarity-" + achievement.rarity.toLowerCase();
    return {
      category: achievement.category.toUpperCase(),
      rarity: achievement.rarity,
      rarityClass,
      iconClass: `${rarityClass}${hidden ? " is-locked" : ""}`,
      iconHref: iconHref(achievement.id),
      accent: achievementAccent(achievement.category),
      title: hidden ? "SECRET ACHIEVEMENT" : achievement.title,
      copy: hidden ? achievement.clue : achievement.detail,
      status: unlockedStateLabel(unlocked, hidden),
      note: [achievementDetailNote(unlocked, hidden, state.achievementRecords?.get(achievement.id)), achievementProvenance(achievement, unlocked)].filter(Boolean).join(" · "),
    };
  }

  function achievementDetailHTML(id: string, model: AchievementDetailsModel) {
    return `<div class="achievement-modal-rail" style="--achievement-accent:${model.accent}"></div><div class="achievement-detail-body"><div class="achievement-detail-head"><div class="achievement-detail-icon ${model.iconClass}">${iconHTML(id)}</div><div><div class="achievement-detail-kicker"><span class="t-micro g400">${esc(model.category)}</span><span class="t-micro ${model.rarityClass}">${esc(model.rarity)}</span></div><h2 class="t-section achievement-detail-title" id="achievement-detail-title">${esc(model.title)}</h2></div><span class="achievement-detail-state t-micro">${model.status}</span></div><div class="achievement-detail-copy"><p class="t-body ink-2" id="achievement-detail-description">${esc(model.copy)}</p><p class="t-micro achievement-detail-note">${esc(model.note)}</p></div><button class="btn-dark achievement-detail-close" id="achievement-detail-close" type="button"><span class="cta-text cta-text-sm">CLOSE DETAILS</span></button></div>`;
  }

  function openAchievementModal(id: string, trigger: HTMLElement | null = null) {
    const achievement = catalog.find(entry => entry.id === id);
    if (!achievement) return;
    const card = $("#achievement-detail-card");
    if (!card) return;
    const model = achievementDetailModel(achievement, state.unlockedAchievements.has(achievement.id));
    if (!host.renderClientSlot("achievementDetails", card, model)) card.innerHTML = achievementDetailHTML(id, model);
    if (trigger instanceof HTMLElement) host.setSurfaceReturnFocus(trigger);
    host.openSurface(MODAL, CLOSE, { trigger });
    $(CLOSE)?.addEventListener("click", closeAchievementModal);
  }

  function closeAchievementModal() {
    host.closeSurface(MODAL);
  }

  function setAchievementFilter(filter = "all") {
    state.achievementFilter = isOption(CATEGORIES, filter) ? filter : "all";
    renderAchievements();
  }

  function setAchievementDateFilter(filter = "all") {
    state.achievementDateFilter = isOption(DATES, filter) ? filter : "all";
    renderAchievements();
  }

  function setAchievementRarityFilter(filter = "all") {
    state.achievementRarityFilter = isOption(RARITIES, filter) ? filter : "all";
    renderAchievements();
  }

  function onCategoryClick(event: Event) {
    if (!(event.target instanceof Element)) return;
    const toggle = event.target.closest<HTMLElement>("[data-achievement-filter-toggle]");
    if (toggle) {
      const panel = $("#profile-panel-achievements .achievements-panel");
      const expanded = panel?.classList.toggle("is-filters-open") === true;
      toggle.setAttribute("aria-expanded", String(expanded));
      return;
    }
    const button = event.target.closest<HTMLButtonElement>("[data-achievement-filter]");
    if (button) setAchievementFilter(button.dataset.achievementFilter);
  }

  function onDateChange(event: Event) {
    if (event.currentTarget instanceof HTMLSelectElement) setAchievementDateFilter(event.currentTarget.value);
  }

  function onRarityChange(event: Event) {
    if (event.currentTarget instanceof HTMLSelectElement) setAchievementRarityFilter(event.currentTarget.value);
  }

  function onCardClick(event: Event) {
    if (!(event.target instanceof Element)) return;
    const card = event.target.closest<HTMLButtonElement>("[data-achievement-id]");
    if (card?.dataset.achievementId) openAchievementModal(card.dataset.achievementId, card);
  }

  function bindProfileAchievementsControls() {
    $("#achievements-filters")?.addEventListener("click", onCategoryClick);
    $("#achievement-date-filter")?.addEventListener("change", onDateChange);
    $("#achievement-rarity-filter")?.addEventListener("change", onRarityChange);
    $("#achievements-grid")?.addEventListener("click", onCardClick);
    $("#achievement-scrim")?.addEventListener("click", closeAchievementModal);
  }

  return {
    renderAchievements, openAchievementModal, closeAchievementModal, setAchievementFilter, setAchievementDateFilter, setAchievementRarityFilter,
    collectionModel, achievementDetailModel, bindProfileAchievementsControls,
  };
}
