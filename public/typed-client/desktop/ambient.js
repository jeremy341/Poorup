export function createHomeAmbient(host) {
    const $ = (selector) => host.getDocument().querySelector(selector);
    let homeClockTimer;
    function renderHomeLocalTime() {
        const clock = $("#home-local-time");
        if (!clock)
            return;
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
