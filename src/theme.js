(() => {
  const root = document.documentElement;
  const key = 'aquathlon-theme';
  try {
    if (localStorage.getItem(key) === 'dark') root.dataset.theme = 'dark';
  } catch {
    // The toggle still works for this page if storage is unavailable.
  }

  const themeColor = document.querySelector('meta[name="theme-color"]');
  const updateBrowserColor = () => {
    themeColor.content = root.dataset.theme === 'dark' ? '#222a36' : '#ffffff';
  };
  updateBrowserColor();

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('theme-toggle');
    toggle.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      const dark = root.dataset.theme !== 'dark';
      if (dark) root.dataset.theme = 'dark';
      else delete root.dataset.theme;
      toggle.setAttribute('aria-pressed', String(dark));
      updateBrowserColor();
      try {
        if (dark) localStorage.setItem(key, 'dark');
        else localStorage.removeItem(key);
      } catch {
        // Keep the current selection even if it cannot be saved.
      }
    });
  });
})();
