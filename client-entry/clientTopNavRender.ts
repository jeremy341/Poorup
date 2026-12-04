// Browser composition for room identity, connection and turn labels.
import { renderClientSlot } from '../public/clientRenderer.js';
import { setText } from './clientDom.js';
import { state } from './clientState.js';
import { createTopNav } from '../client-v2/src/desktop/topNav.js';

export { CONNECTION_COPY } from '../client-v2/src/desktop/topNav.js';
export const { renderConnectionStatus, renderTopNav, turnTagText } = createTopNav({
  getDocument: () => document,
  getState: () => state,
  setText,
  renderRoomHeader: (node, model) => renderClientSlot('gameRoomHeader', node, model),
  renderTurnLabel: (node, model) => renderClientSlot('gameTurnLabel', node, model),
});
