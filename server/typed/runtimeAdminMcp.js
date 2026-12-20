import path from 'node:path';
import express from 'express';
import { createAdminGuard } from './adminOpsGuard.js';
import { createAdminMcpActions } from './adminMcpActions.js';
import { createAdminMcpTokenStore } from './adminMcpCredentials.js';
import { registerAdminMcpCredentialRoutes } from './adminMcpCredentialRoutes.js';
import { registerAdminMcpTransport } from './adminMcpTransport.js';
import { registerAdminMcpTools } from './adminMcpTools.js';
import { buildAnalyticsBalance, isAdminAccount, setAnalyticsNoStoreHeaders } from './analyticsApi.js';
import { parseAllowedHosts } from './securityHeaders.js';
import { parseAllowedOrigins } from './serverConfig.js';
export function registerRuntimeAdminMcp(app, { env, production, dataDirectory, publicOrigin, accountResolver, accountStore, adminIds, registry, rollup, }) {
    const credentialPath = dataDirectory ? path.join(dataDirectory, 'admin-mcp-credentials.json') : '';
    if (!credentialPath)
        return { registerAction: undefined, purgeCredentials: undefined };
    let store;
    try {
        store = createAdminMcpTokenStore({ filePath: credentialPath });
    }
    catch {
        // A quarantined credential file must never authenticate a caller or stop the game.
        console.error('Admin MCP credential storage is unavailable.');
        return {
            registerAction: undefined,
            purgeCredentials: (accountId) => createAdminMcpTokenStore({ filePath: credentialPath }).revokeAll(accountId),
        };
    }
    const actions = createAdminMcpActions();
    const allowedOrigins = [...new Set([publicOrigin, ...parseAllowedOrigins(env)].filter(origin => origin && origin !== '*'))];
    const configuredHosts = parseAllowedHosts(env.POORUP_ALLOWED_HOSTS);
    const localHosts = production ? [] : ['localhost', '127.0.0.1', '[::1]'];
    const allowedHosts = configuredHosts.length
        ? configuredHosts
        : [...new Set([...allowedOrigins.map(origin => new URL(origin).hostname), ...localHosts])];
    // Token management keeps the dashboard's account session and origin checks.
    // The bearer credential is only recognized at the MCP endpoint.
    registerAdminMcpCredentialRoutes(app, {
        store, adminIds, publicOrigin,
        accountResolver: req => {
            const account = accountResolver(req);
            return account?.accountDeactivated ? null : account;
        },
        createRouter: express.Router,
        json: express.json,
        createAdminGuard: options => createAdminGuard({ ...options, isAdminAccount }),
        setAnalyticsNoStoreHeaders,
    });
    registerAdminMcpTransport(app, {
        allowedOrigins, allowedHosts, requireHttps: production, maxRequestBodySize: 32 * 1024,
        authenticate: authorization => {
            const principal = store.authenticate(authorization);
            if (!principal || !isAdminAccount(principal.accountId, adminIds))
                return null;
            const owner = accountStore.getAccountById(principal.accountId);
            return owner && !owner.accountDeactivated ? principal : null;
        },
        registerTools: (server, principal) => {
            registerAdminMcpTools(server, principal, async (action) => {
                if (action.method === 'GET' && action.path === '/admin/analytics/balance') {
                    const report = buildAnalyticsBalance({
                        rollup, registry, adminIds, accountId: principal.accountId, query: action.query, includeStale: action.query?.includeStale !== 'false',
                    });
                    return { status: report.success ? 200 : report.status, body: report };
                }
                // Defense in depth if an MCP catalog entry later gains a write path.
                if (action.method === 'POST' && principal.scope !== 'operate') {
                    return { status: 403, body: { success: false, error: 'An operate credential is required.' } };
                }
                return actions.invoke(principal.accountId, action);
            });
        },
    });
    return { registerAction: actions.register, purgeCredentials: store.revokeAll };
}
