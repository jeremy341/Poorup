// Decorative clock for the Home screen.
interface HomeAmbientHost {
  readonly getDocument: () => Document;
  readonly setInterval: (callback: () => void, delay: number) => number;
  readonly clearInterval: (timer?: number) => void;
}

export function createHomeAmbient(host: HomeAmbientHost) {
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.getDocument().querySelector<T>(selector);
  let homeClockTimer: number | undefined;

  function renderHomeLocalTime() {
    const clock = $<HTMLTimeElement>("#home-local-time");
    if (!clock) return;
    const now = new Date();
    clock.textContent = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
    clock.dateTime = now.toISOString();
  }

  function startHomeClock() {
    host.clearInterval(homeClockTimer);
    renderHomeLocalTime();
    homeClockTimer = host.setInterval(renderHomeLocalTime, 15000);
  }

  function stopHomeClock() {
    host.clearInterval(homeClockTimer);
    homeClockTimer = undefined;
  }

  return { renderHomeLocalTime, startHomeClock, stopHomeClock };
}
