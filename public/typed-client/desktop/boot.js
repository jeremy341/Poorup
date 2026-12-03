const DEFAULT_STORAGE_KEY = 'poorup.client.preview';
const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/;
export function isLoopbackHost(hostname) {
    return LOOPBACK.test(hostname);
}
function isRenderer(choice) {
    return choice === 'react' || choice === 'legacy';
}
export function desktopRenderer({ hostname, search, pageDefault, getSessionStorage }) {
    const preferred = pageDefault === 'react' ? 'react' : 'legacy';
    if (!isLoopbackHost(hostname))
        return preferred;
    let choice = new URLSearchParams(search).get('client');
    try {
        const storage = getSessionStorage();
        if (isRenderer(choice))
            storage.setItem(DEFAULT_STORAGE_KEY, choice);
        else
            choice = storage.getItem(DEFAULT_STORAGE_KEY);
    }
    catch {
        // An explicit choice still works even when the browser disallows tab storage.
    }
    return isRenderer(choice) ? choice : preferred;
}
export async function bootDesktop({ shell, chooseRenderer, activateReact, bindApplication, markReady, warn }) {
    const wasInert = shell.inert;
    shell.inert = true;
    let renderer = 'legacy';
    try {
        if (chooseRenderer() === 'react') {
            try {
                await activateReact();
                renderer = 'react';
            }
            catch (error) {
                warn('Poorup React client could not start; using the original presentation.', error);
            }
        }
        // Never retry application startup after it might have bound a socket or
        // registered listeners. Fallback only covers the optional render bundle.
        await bindApplication();
        markReady(renderer);
        return renderer;
    }
    finally {
        shell.inert = wasInert;
    }
}
export async function startLocalPreviews(renderer, host) {
    if (renderer !== 'react' || !isLoopbackHost(host.hostname))
        return;
    const query = new URLSearchParams(host.search);
    let parlorActive = false;
    if (query.get('design') === 'parlor') {
        try {
            parlorActive = await host.activateParlor();
        }
        catch (error) {
            host.warn('Poorup Parlor preview could not start; using the original layout.', error);
        }
    }
    const diceChoice = query.get('dice');
    if (diceChoice !== 'three' && (!parlorActive || diceChoice === 'legacy'))
        return;
    try {
        await host.activateDice();
    }
    catch (error) {
        host.warn('Poorup 3D dice preview could not start; using the original dice.', error);
    }
}
