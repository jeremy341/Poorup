// BOARD FEED: the table events as a scrollable list in the
// Generated from client-ts/clientBoardFeed.ts. Do not edit directly.
// board centre, newest first. The Event Log drawer numbers the same log.
import { esc } from "./clientDom.js";
import { hasClientRenderer, renderClientSlot } from "./clientRenderer.js";
import { state } from "./clientState.js";
const MAX_FEED_LINES = 40;
let renderedSignature = "";
// Split the unescaped original so digits inside an HTML entity produced by
// escaping (e.g. the apostrophe) aren't accidentally turned into a number.
const LOG_NUMBER = /(\$?\d[\d,.]*\d|\$?\d)/g;
export function logLineTokens(line) {
    return String(line).split(LOG_NUMBER)
        .map((value, index) => ({ kind: index % 2 ? "number" : "text", value }))
        .filter(({ value }) => value !== "");
}
export function logLineHTML(line) {
    return logLineTokens(line).map(({ kind, value }) => kind === "number" ? `<span class="log-num">${esc(value)}</span>` : esc(value)).join("");
}
export function renderGameLogRows(target, placement, lines) {
    if (!target || !hasClientRenderer("gameLog"))
        return false;
    const rows = lines.map((line, age) => ({
        age, ordinal: String(lines.length - age).padStart(2, "0"), tokens: logLineTokens(line),
    }));
    const model = { rows, placement };
    return renderClientSlot("gameLog", target, model);
}
export function renderBoardFeed() {
    const host = document.querySelector("#board-feed-lines");
    if (!host)
        return;
    const log = state.log || [];
    const lines = log.slice(0, MAX_FEED_LINES);
    const signature = lines.join("\u0000");
    if (signature === renderedSignature)
        return;
    renderedSignature = signature;
    if (!renderGameLogRows(host, "board", lines)) {
        host.innerHTML = lines
            .map((line, index) => `<p class="board-feed-line" data-age="${index}">${logLineHTML(line)}</p>`)
            .join("");
    }
    const feed = document.querySelector("#board-feed");
    if (feed)
        feed.hidden = lines.length === 0;
}
