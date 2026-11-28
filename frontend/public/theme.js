// Run before the stylesheet and React to avoid a flash of the wrong theme.
(() => {
  let preference = 'system';
  try {
    preference = window.localStorage.getItem('vocabulary-trainer-theme') || 'system';
  } catch { /* Storage may be unavailable in private browsing. */ }
  const dark = preference === 'dark' || (preference !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#131a16' : '#f8f9f6';
})();
