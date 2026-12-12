import { hasClientRenderer, renderClientSlot } from '../client-ts/clientRenderer.js';

import { createChatFeedProjection } from '../client-v2/src/gameplay/tableCommunication.js';
import type { ChatMessage } from '../client-v2/src/gameplay/tableCommunication.js';

export { createChatFeedProjection, getChatRenderPlan, hasUnrenderedMessages } from '../client-v2/src/gameplay/tableCommunication.js';

const feedProjections = new WeakMap<HTMLElement, ReturnType<typeof createChatFeedProjection>>();

export function renderChatFeed(body: HTMLElement | null | undefined, recent: readonly ChatMessage[], tailIndex: number) {
  if (!body || !hasClientRenderer('chatFeed')) return false;
  let project = feedProjections.get(body);
  if (!project) {
    project = createChatFeedProjection();
    feedProjections.set(body, project);
  }
  return renderClientSlot('chatFeed', body, project(recent, tailIndex));
}
