// Compatibility entry for crawler-facing routes while page renderers are migrated.
import { renderAboutPage } from './aboutPage.js';
import { renderRulesPage } from './rulesPage.js';
import { aboutMarkdown, llmsFullText, robotsTxt, rulesMarkdown, sitemapXml } from './seoFiles.js';
import { indexingApproved as isIndexingApproved } from './metadata.js';
import { registerSeoRoutes as registerTypedSeoRoutes } from './typed/seoRoutes.js';

export function registerSeoRoutes(app, options) {
  return registerTypedSeoRoutes(app, {
    ...options,
    renderAboutPage, renderRulesPage, isIndexingApproved,
    aboutMarkdown, llmsFullText, robotsTxt, rulesMarkdown, sitemapXml,
  });
}
