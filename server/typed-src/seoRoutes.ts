// Crawler-facing routes: the plain About and Rules pages, their Markdown copies, llms-full.txt, sitemap.xml and robots.txt.
import type { HttpRouter, RouteRequest } from './httpRouteContracts.js';

type SeoOptions = {
  env: NodeJS.ProcessEnv;
  pageEnv: NodeJS.ProcessEnv;
  publicOrigin: string;
  renderAboutPage(options: { env: NodeJS.ProcessEnv }): string;
  renderRulesPage(options: { env: NodeJS.ProcessEnv }): string;
  isIndexingApproved(env: NodeJS.ProcessEnv): boolean;
  aboutMarkdown(): string;
  llmsFullText(): string;
  rulesMarkdown(): string;
  robotsTxt(options: { approved: boolean; origin: string }): string;
  sitemapXml(options: { origin: string }): string;
};

export function registerSeoRoutes(app: HttpRouter<RouteRequest>, {
  env, pageEnv, publicOrigin, renderAboutPage, renderRulesPage, isIndexingApproved,
  aboutMarkdown, llmsFullText, robotsTxt, rulesMarkdown, sitemapXml,
}: SeoOptions) {
  // A plain, crawlable page that explains the game in words (also feeds the FAQ rich result).
  app.get('/about', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(renderAboutPage({ env: pageEnv }));
  });

  app.get('/rules', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(renderRulesPage({ env: pageEnv }));
  });

  const indexingApproved = isIndexingApproved(env);

  // robots.txt, the sitemap and the crawler text files are public, shared by every
  // client, and only change on a restart, so an hour of shared caching is safe.
  const CRAWLER_TEXT_CACHE = 'public, max-age=3600';
  app.get('/sitemap.xml', (_req, res, next) => {
    if (!indexingApproved) return next();
    res.setHeader('Cache-Control', CRAWLER_TEXT_CACHE);
    return res.type('application/xml').send(sitemapXml({ origin: publicOrigin }));
  });
  // Markdown copies of the indexable pages exist only with indexing on, like the
  // sitemap; the full-text file describes the game, so it is served like llms.txt.
  app.get('/about.md', (_req, res, next) => {
    if (!indexingApproved) return next();
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('text/markdown').send(aboutMarkdown());
  });
  app.get('/rules.md', (_req, res, next) => {
    if (!indexingApproved) return next();
    res.setHeader('Cache-Control', 'no-cache');
    return res.type('text/markdown').send(rulesMarkdown());
  });
  app.get('/llms-full.txt', (_req, res) => {
    res.setHeader('Cache-Control', CRAWLER_TEXT_CACHE);
    return res.type('text/plain').send(llmsFullText());
  });

  app.get('/robots.txt', (_req, res) => {
    res.setHeader('Cache-Control', CRAWLER_TEXT_CACHE);
    return res.type('text').send(robotsTxt({ approved: indexingApproved, origin: publicOrigin }));
  });
}
