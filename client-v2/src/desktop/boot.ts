/** The choice is a trusted page default, with per-tab overrides on loopback only. */
export type DesktopRenderer = 'legacy' | 'react';

const DEFAULT_STORAGE_KEY = 'poorup.client.preview';
const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]|::1)$/;

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK.test(hostname);
}

interface RendererChoice {
  readonly hostname: string;
  readonly search: string;
  readonly pageDefault?: string;
  readonly getSessionStorage: () => Pick<Storage, 'getItem' | 'setItem'>;
}

function isRenderer(choice: string | null): choice is DesktopRenderer {
  return choice === 'react' || choice === 'legacy';
}

export function desktopRenderer({ hostname, search, pageDefault, getSessionStorage }: RendererChoice): DesktopRenderer {
  const preferred = pageDefault === 'react' ? 'react' : 'legacy';
  if (!isLoopbackHost(hostname)) return preferred;

  let choice = new URLSearchParams(search).get('client');
  try {
    const storage = getSessionStorage();
    if (isRenderer(choice)) storage.setItem(DEFAULT_STORAGE_KEY, choice);
    else choice = storage.getItem(DEFAULT_STORAGE_KEY);
  } catch {
    // An explicit choice still works even when the browser disallows tab storage.
  }
  return isRenderer(choice) ? choice : preferred;
}

interface BootHost {
  readonly shell: Pick<HTMLElement, 'inert'>;
  readonly chooseRenderer: () => DesktopRenderer;
  /** Must complete React registration before the application starts; no-op on a missing bundle. */
  readonly activateReact: () => Promise<void>;
  readonly bindApplication: () => Promise<void>;
  readonly markReady: (renderer: DesktopRenderer) => void;
  readonly warn: (message: string, error: unknown) => void;
}

export async function bootDesktop({ shell, chooseRenderer, activateReact, bindApplication, markReady, warn }: BootHost): Promise<DesktopRenderer> {
  const wasInert = shell.inert;
  shell.inert = true;
  let renderer: DesktopRenderer = 'legacy';
  try {
    if (chooseRenderer() === 'react') {
      try {
        await activateReact();
        renderer = 'react';
      } catch (error) {
        warn('Poorup React client could not start; using the original presentation.', error);
      }
    }
    // Never retry application startup after it might have bound a socket or
    // registered listeners. Fallback only covers the optional render bundle.
    await bindApplication();
    markReady(renderer);
    return renderer;
  } finally {
    shell.inert = wasInert;
  }
}

interface PreviewHost {
  readonly hostname: string;
  readonly search: string;
  readonly activateParlor: () => Promise<boolean>;
  readonly activateDice: () => Promise<void>;
  readonly warn: BootHost['warn'];
}

export async function startLocalPreviews(renderer: DesktopRenderer, host: PreviewHost): Promise<void> {
  if (renderer !== 'react' || !isLoopbackHost(host.hostname)) return;
  const query = new URLSearchParams(host.search);
  let parlorActive = false;
  if (query.get('design') === 'parlor') {
    try {
      parlorActive = await host.activateParlor();
    } catch (error) {
      host.warn('Poorup Parlor preview could not start; using the original layout.', error);
    }
  }
  const diceChoice = query.get('dice');
  if (diceChoice !== 'three' && (!parlorActive || diceChoice === 'legacy')) return;
  try {
    await host.activateDice();
  } catch (error) {
    host.warn('Poorup 3D dice preview could not start; using the original dice.', error);
  }
}
