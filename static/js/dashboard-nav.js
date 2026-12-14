(() => {
  const key = 'omnilab-dashboard-sidebar-collapsed';
  const root = document.documentElement;
  const isDesktop = () => window.matchMedia('(min-width: 851px)').matches;
  const stored = localStorage.getItem(key) === 'true';
  if (stored && isDesktop()) root.classList.add('dashboard-sidebar-collapsed');
  document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('dashboard-sidebar');
    const collapse = document.getElementById('sidebar-collapse');
    const menu = document.getElementById('dashboard-mobile-menu');
    const backdrop = document.getElementById('dashboard-sidebar-backdrop');
    const setMobileOpen = open => {
      root.classList.toggle('dashboard-mobile-open', open);
      menu.setAttribute('aria-expanded', String(open));
      menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
      backdrop.hidden = !open;
      if (open) sidebar.querySelector('.sidebar-link')?.focus();
      else menu.focus();
    };
    menu.addEventListener('click', () => setMobileOpen(!root.classList.contains('dashboard-mobile-open')));
    backdrop.addEventListener('click', () => setMobileOpen(false));
    collapse.addEventListener('click', () => {
      if (!isDesktop()) { setMobileOpen(false); return; }
      const closed = root.classList.toggle('dashboard-sidebar-collapsed');
      localStorage.setItem(key, String(closed));
      collapse.setAttribute('aria-expanded', String(!closed));
      collapse.setAttribute('aria-label', closed ? 'Expand sidebar' : 'Collapse sidebar');
      collapse.querySelector('.sidebar-link-text').textContent = closed ? 'Expand' : 'Collapse';
    });
    if (root.classList.contains('dashboard-sidebar-collapsed')) {
      collapse.setAttribute('aria-expanded', 'false');
      collapse.setAttribute('aria-label', 'Expand sidebar');
      collapse.querySelector('.sidebar-link-text').textContent = 'Expand';
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && root.classList.contains('dashboard-mobile-open')) setMobileOpen(false);
    });
    window.matchMedia('(min-width: 851px)').addEventListener('change', () => {
      if (root.classList.contains('dashboard-mobile-open')) setMobileOpen(false);
      root.classList.toggle('dashboard-sidebar-collapsed', isDesktop() && localStorage.getItem(key) === 'true');
    });
  });
})();
