(() => {
  const key = 'omnilab-dashboard-sidebar-collapsed';
  const root = document.documentElement;
  const isDesktop = () => window.matchMedia('(min-width: 851px)').matches;
  const stored = localStorage.getItem(key) === 'true';
  const widthKey = 'omnilab-dashboard-sidebar-width';
  const savedWidth = Number(localStorage.getItem(widthKey));
  if (Number.isFinite(savedWidth) && savedWidth >= 200 && savedWidth <= 360) root.style.setProperty('--dashboard-sidebar-width', `${savedWidth}px`);
  if (stored && isDesktop()) root.classList.add('dashboard-sidebar-collapsed');
  document.addEventListener('DOMContentLoaded', () => {
    const sidebar = document.getElementById('dashboard-sidebar');
    const collapse = document.getElementById('sidebar-collapse');
    const menu = document.getElementById('dashboard-mobile-menu');
    const backdrop = document.getElementById('dashboard-sidebar-backdrop');
    const resize = document.getElementById('dashboard-sidebar-resize');
    const setWidth = width => {
      const bounded = Math.max(200, Math.min(360, Math.round(width)));
      root.style.setProperty('--dashboard-sidebar-width', `${bounded}px`);
      resize.setAttribute('aria-valuenow', String(bounded));
      localStorage.setItem(widthKey, String(bounded));
    };
    resize.setAttribute('aria-valuenow', String(savedWidth >= 200 && savedWidth <= 360 ? savedWidth : 270));
    resize.addEventListener('pointerdown', event => {
      if (!isDesktop() || root.classList.contains('dashboard-sidebar-collapsed')) return;
      event.preventDefault();
      root.classList.add('dashboard-sidebar-resizing');
      resize.setPointerCapture(event.pointerId);
    });
    resize.addEventListener('pointermove', event => {
      if (resize.hasPointerCapture(event.pointerId)) setWidth(event.clientX);
    });
    const stopResize = () => root.classList.remove('dashboard-sidebar-resizing');
    resize.addEventListener('pointerup', stopResize);
    resize.addEventListener('pointercancel', stopResize);
    resize.addEventListener('keydown', event => {
      if (!isDesktop() || root.classList.contains('dashboard-sidebar-collapsed')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const current = Number(localStorage.getItem(widthKey)) || 270;
      setWidth(current + (event.key === 'ArrowRight' ? 10 : -10));
    });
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
      collapse.dataset.label = closed ? 'Expand' : 'Collapse';
    });
    if (root.classList.contains('dashboard-sidebar-collapsed')) {
      collapse.setAttribute('aria-expanded', 'false');
      collapse.setAttribute('aria-label', 'Expand sidebar');
      collapse.querySelector('.sidebar-link-text').textContent = 'Expand';
      collapse.dataset.label = 'Expand';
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
