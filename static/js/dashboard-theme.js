(() => {
  const key = 'omnilab-dashboard-theme';
  const allowed = new Set(['system', 'light', 'dark']);
  const stored = localStorage.getItem(key);
  let choice = allowed.has(stored) ? stored : 'system';
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    document.documentElement.dataset.dashboardTheme = choice === 'system' ? (systemDark.matches ? 'dark' : 'light') : choice;
    document.querySelectorAll('button[data-dashboard-theme]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.dashboardTheme === choice));
    });
  };
  apply();
  systemDark.addEventListener('change', () => { if (choice === 'system') apply(); });
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    const menu = document.getElementById('dashboard-account-menu');
    const panel = document.getElementById('dashboard-theme-panel');
    const main = document.getElementById('dashboard-menu-main');
    const open = document.getElementById('dashboard-theme-open');
    const closePanel = () => { panel.hidden = true; main.hidden = false; open.setAttribute('aria-expanded', 'false'); };
    open?.addEventListener('click', () => { panel.hidden = false; main.hidden = true; open.setAttribute('aria-expanded', 'true'); });
    document.getElementById('dashboard-theme-back')?.addEventListener('click', closePanel);
    document.querySelectorAll('button[data-dashboard-theme]').forEach(button => button.addEventListener('click', () => {
      choice = button.dataset.dashboardTheme;
      localStorage.setItem(key, choice);
      apply();
      menu.open = false;
      closePanel();
    }));
    document.addEventListener('pointerdown', event => {
      if (menu?.open && !menu.contains(event.target)) { menu.open = false; closePanel(); }
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && menu?.open) { menu.open = false; closePanel(); menu.querySelector('summary').focus(); }
    });
    menu?.addEventListener('toggle', () => { if (!menu.open) closePanel(); });
  });
})();
