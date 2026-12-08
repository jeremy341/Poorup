// Applies the saved theme before the app paints, so a dark-theme reload does not flash light. Loaded as an external script:
// the CSP (script-src 'self') allows no inline script. Keep the storage key in sync with src/lib/theme.ts.
(function () {
  var preference = 'system';
  try {
    var saved = window.localStorage.getItem('poorup-admin-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') preference = saved;
  } catch (error) { /* storage blocked: follow the system */ }
  var dark = preference === 'dark' || (preference === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
