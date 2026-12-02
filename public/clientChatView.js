import { hasClientRenderer, renderClientSlot } from './clientRenderer.js';

export function getChatRenderPlan({
  isFirstRender = false,
  isNearBottom = false,
  roomChanged = false,
  hasNewMessages = false,
} = {}) {
  const resetView = isFirstRender || roomChanged;
  const shouldFollow = isNearBottom && hasNewMessages;
  return {
    updateContent: resetView || shouldFollow,
    followBottom: resetView || shouldFollow,
    showNewMessages: !resetView && !isNearBottom && hasNewMessages,
  };
}

// An empty chat has no tail: normalise undefined to null so it matches the null the renderer stores,
// otherwise every render of an empty chat looks like a new message.
export function hasUnrenderedMessages(messages, renderedCount, renderedTail) {
  return messages.length !== renderedCount || (messages.at(-1) ?? null) !== renderedTail;
}

const feedProjections = new WeakMap();

// Match the old log's append/trim or replace decision. Reusing the *mounted*
// row keys (not array indexes, sender names or text) preserves DOM selection
// and only announces genuinely added rows, even when the 60-row window rolls.
export function createChatFeedProjection() {
  let nextKey = 0;
  let mounted = [];
  function project(message) {
    const key = nextKey++;
    const text = String(message.text);
    return message.system
      ? { key, kind: 'system', text }
      : { key, kind: 'player', text, who: String(message.who), color: String(message.color ?? '') };
  }
  return function projectFeed(recent, tailIndex) {
    const retain = Number.isInteger(tailIndex) && tailIndex >= 0 && tailIndex < recent.length;
    mounted = retain
      ? [...mounted, ...recent.slice(tailIndex + 1).map(project)].slice(-recent.length)
      : recent.map(project);
    return { rows: mounted };
  };
}

export function renderChatFeed(body, recent, tailIndex) {
  if (!body || !hasClientRenderer('chatFeed')) return false;
  let project = feedProjections.get(body);
  if (!project) {
    project = createChatFeedProjection();
    feedProjections.set(body, project);
  }
  return renderClientSlot('chatFeed', body, project(recent, tailIndex));
}
