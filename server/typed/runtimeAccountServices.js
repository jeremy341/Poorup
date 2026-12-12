import path from 'node:path';
import { resolveHandshakeSession } from './serverConfig.js';
function runtimeDataFilePath(dataDirectory, filename) {
    return dataDirectory ? path.join(dataDirectory, filename) : '';
}
export function createRuntimeAccountServices(deps) {
    const { env, dataDirectory, publicOrigin, httpsDeployment, accountStore } = deps;
    const sessionStore = deps.createSessionStore({
        filePath: runtimeDataFilePath(dataDirectory, 'sessions.json'),
        secure: httpsDeployment,
    });
    const requestAccount = deps.createRequestAccount({ accountStore, sessionStore });
    deps.io.use((socket, next) => {
        const cookieHeader = socket.handshake?.headers?.cookie || socket.request?.headers?.cookie || '';
        const cookies = deps.parseCookieHeader(cookieHeader);
        const session = resolveHandshakeSession(value => sessionStore.resolve(value), cookies[deps.sessionCookieName]);
        if (session) {
            socket.data.sessionId = session.sessionId;
            socket.data.sessionAccountId = session.accountId;
        }
        // Read the operator cookie at handshake. Its expiry and revocation are checked live.
        socket.data.maintenanceAccess = deps.maintenanceAccess.grantFromCookieHeader(cookieHeader);
        next();
    });
    // Do not advertise a provider key that cannot be sent in an HTTP header.
    const key = String(env.POORUP_MAIL_API_KEY || '').trim();
    const apiKey = /[\u0000-\u001f\u007f]/.test(key) ? '' : key;
    const mailAdapter = deps.createMailAdapter({ env, config: { apiKey } });
    const accountRecovery = deps.createAccountRecovery({
        accountStore,
        mailAdapter,
        sessionStore,
        publicOrigin: publicOrigin || '',
        filePath: runtimeDataFilePath(dataDirectory, 'recovery-tokens.json'),
    });
    return { sessionStore, requestAccount, mailAdapter, accountRecovery };
}
