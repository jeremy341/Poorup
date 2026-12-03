// Browser composition for the established desktop page-header slot.
import { hasClientRenderer, renderClientSlot } from '../public/clientRenderer.js';
import { createHeaderNavigation } from '../client-v2/src/desktop/headers.js';

export const { updateDesktopNavigation, updateDesktopHomeTab } = createHeaderNavigation({
  getDocument: () => document,
  isRendered: () => hasClientRenderer('pageHeader'),
  paintHeader: (node, model) => renderClientSlot('pageHeader', node, model),
});
