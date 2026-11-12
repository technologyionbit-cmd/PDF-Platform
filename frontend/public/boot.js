/* eslint-disable no-unused-vars, no-empty -- ES5 on purpose: runs in every browser before the bundle loads. */
/* Runs before first paint (loaded by a blocking <script src> in index.html): no theme or
   direction flash. Kept as a separate file, not an inline script, so the page works under
   Content-Security-Policy "script-src 'self'". */
/* Apply the saved theme before first paint (no flash). Mirrors src/context/ThemeContext.jsx. */
(function () {
  var pref = 'light';
  try { pref = localStorage.getItem('fh-theme') || 'light'; } catch (e) {}
  var dark = pref === 'dark' || (pref === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  /* Language and direction before first paint. Mirrors src/i18n/index.jsx (detectLanguage). */
  var langs = ['en', 'ar', 'fr', 'es'], lang = null;
  try { lang = localStorage.getItem('fh-lang'); } catch (e) {}
  if (langs.indexOf(lang) < 0) {
    var nav = (navigator.languages || [navigator.language || 'en']);
    lang = 'en';
    for (var i = 0; i < nav.length; i++) { var c = String(nav[i]).slice(0, 2).toLowerCase(); if (langs.indexOf(c) >= 0) { lang = c; break; } }
  }
  document.documentElement.setAttribute('lang', lang);
  document.documentElement.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();
