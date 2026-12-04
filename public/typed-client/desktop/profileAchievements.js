// Display state only. The existing account/guest paths remain the authority
// for granting unlocks, recording them, and loading the catalog.
import { formatStatDate } from "./profileStatistics.js";
const CATEGORIES = ["all", "visible", "global", "social", "secret", "minigame"];
const DATES = ["all", "recent", "month", "newest", "oldest"];
const RARITIES = ["all", "common", "uncommon", "rare", "epic", "legendary", "mythical"];
const NO_ACHIEVEMENTS = "NO ACHIEVEMENTS IN THIS FILTER.";
const MODAL = "#achievement-modal";
const CLOSE = "#achievement-detail-close";
function isOption(choices, value) {
    return choices.some(choice => choice === value);
}
function unlockedStateLabel(unlocked, hidden) {
    return unlocked ? "UNLOCKED" : hidden ? "HIDDEN" : "LOCKED";
}
function achievementAccent(category) {
    if (category === "global")
        return "#d74438";
    if (category === "social")
        return "#286ea1";
    if (category === "minigame")
        return "#35a653";
    return "#d9a62f";
}
function achievementDetailNote(unlocked, hidden, recordedAt) {
    if (unlocked)
        return recordedAt ? `RECORDED · ${formatStatDate(recordedAt)}` : "RECORDED IN YOUR PARLOR LOG";
    return hidden ? "UNLOCK CONDITION HIDDEN" : "KEEP PLAYING TO UNLOCK";
}
export function createProfileAchievements(host) {
    const { state, catalog, escape: esc, iconHref, iconHTML, patrolEnabled } = host;
    const $ = (selector) => host.getDocument().querySelector(selector);
    function listedAchievements(unlocked) {
        // When Patrol is disabled, leave badges already earned in the collection.
        return catalog.filter(achievement => patrolEnabled || achievement.category !== "minigame" || unlocked.has(achievement.id));
    }
    function recordedMs(id) {
        return Date.parse(state.achievementRecords?.get(id) || "");
    }
    function dateFiltered(visible, filter, now) {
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
    function achievementProvenance(achievement, unlocked) {
        if (!unlocked || achievement.category !== "minigame")
            return "";
        return state.account?.account ? "MAY INCLUDE LEGACY OR LOCAL UNLOCKS" : "LOCAL UNLOCK";
    }
    // This whitelist never passes the account, subject, unlock condition,
    // clue, or exact recorded timestamp into a grid renderer.
    function achievementCardModel(achievement, unlocked) {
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
        const visible = listed.filter(achievement => ((category === "all" || achievement.category === category || (category === "secret" && achievement.secret))
            && (rarity === "all" || achievement.rarity.toLowerCase() === rarity)));
        const cards = dateFiltered(visible, state.achievementDateFilter, host.now()).map(achievement => achievementCardModel(achievement, unlocked.has(achievement.id)));
        return {
            count: `${catalog.filter(achievement => unlocked.has(achievement.id)).length}/${listed.length}`,
            total: listed.length,
            grid: { cards, emptyMessage: NO_ACHIEVEMENTS },
        };
    }
    function achievementCardHTML(card) {
        return `<button class="${card.cardClass}" type="button" data-achievement-id="${esc(card.id)}" aria-haspopup="dialog" aria-label="${esc(card.accessibleName)}"><span class="achievement-icon-wrap">${iconHTML(card.id)}</span><span class="achievement-card-main"><span class="achievement-card-top"><span class="t-micro achievement-category">${card.category}</span><span class="t-micro achievement-rarity ${card.rarityClass}">${card.rarity}</span></span><strong class="t-label f13 achievement-title">${esc(card.title)}</strong><span class="t-micro ink-3 achievement-short">${esc(card.short)}</span>${card.provenance ? `<span class="t-micro ink-3">${esc(card.provenance)}</span>` : ""}</span></button>`;
    }
    function renderAchievements() {
        const root = $("#achievements-grid");
        if (!root)
            return;
        const { count, total, grid } = collectionModel();
        const document = host.getDocument();
        root.setAttribute("aria-label", "Achievement collection, " + total + " items");
        $("#profile-achievement-count")?.replaceChildren(document.createTextNode(count));
        $("#achievements-progress-value")?.replaceChildren(document.createTextNode(count));
        document.querySelectorAll("#achievements-filters [data-achievement-filter]").forEach((button) => {
            const active = button.dataset.achievementFilter === state.achievementFilter;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        const dateSelect = $("#achievement-date-filter");
        const raritySelect = $("#achievement-rarity-filter");
        if (dateSelect)
            dateSelect.value = state.achievementDateFilter;
        if (raritySelect)
            raritySelect.value = state.achievementRarityFilter;
        if (host.renderClientSlot("achievements", root, grid))
            return;
        root.innerHTML = grid.cards.length ? grid.cards.map(achievementCardHTML).join("") : `<p class="t-body ink-3 achievements-empty">${grid.emptyMessage}</p>`;
    }
    function achievementDetailModel(achievement, unlocked) {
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
    function achievementDetailHTML(id, model) {
        return `<div class="achievement-modal-rail" style="--achievement-accent:${model.accent}"></div><div class="achievement-detail-body"><div class="achievement-detail-head"><div class="achievement-detail-icon ${model.iconClass}">${iconHTML(id)}</div><div><div class="achievement-detail-kicker"><span class="t-micro g400">${esc(model.category)}</span><span class="t-micro ${model.rarityClass}">${esc(model.rarity)}</span></div><h2 class="t-section achievement-detail-title" id="achievement-detail-title">${esc(model.title)}</h2></div><span class="achievement-detail-state t-micro">${model.status}</span></div><div class="achievement-detail-copy"><p class="t-body ink-2" id="achievement-detail-description">${esc(model.copy)}</p><p class="t-micro achievement-detail-note">${esc(model.note)}</p></div><button class="btn-dark achievement-detail-close" id="achievement-detail-close" type="button"><span class="cta-text cta-text-sm">CLOSE DETAILS</span></button></div>`;
    }
    function openAchievementModal(id, trigger = null) {
        const achievement = catalog.find(entry => entry.id === id);
        if (!achievement)
            return;
        const card = $("#achievement-detail-card");
        if (!card)
            return;
        const model = achievementDetailModel(achievement, state.unlockedAchievements.has(achievement.id));
        if (!host.renderClientSlot("achievementDetails", card, model))
            card.innerHTML = achievementDetailHTML(id, model);
        if (trigger instanceof HTMLElement)
            host.setSurfaceReturnFocus(trigger);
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
    function onCategoryClick(event) {
        if (!(event.target instanceof Element))
            return;
        const toggle = event.target.closest("[data-achievement-filter-toggle]");
        if (toggle) {
            const panel = $("#profile-panel-achievements .achievements-panel");
            const expanded = panel?.classList.toggle("is-filters-open") === true;
            toggle.setAttribute("aria-expanded", String(expanded));
            return;
        }
        const button = event.target.closest("[data-achievement-filter]");
        if (button)
            setAchievementFilter(button.dataset.achievementFilter);
    }
    function onDateChange(event) {
        if (event.currentTarget instanceof HTMLSelectElement)
            setAchievementDateFilter(event.currentTarget.value);
    }
    function onRarityChange(event) {
        if (event.currentTarget instanceof HTMLSelectElement)
            setAchievementRarityFilter(event.currentTarget.value);
    }
    function onCardClick(event) {
        if (!(event.target instanceof Element))
            return;
        const card = event.target.closest("[data-achievement-id]");
        if (card?.dataset.achievementId)
            openAchievementModal(card.dataset.achievementId, card);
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
