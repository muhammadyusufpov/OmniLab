(() => {
  const links = [...document.querySelectorAll('[data-legal-link]')];
  const sections = links.map(link => document.getElementById(link.hash.slice(1)));
  if (!links.length || sections.some(section => !section)) return;
  const setActive = index => {
    links.forEach((link, position) => {
      if (position === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  };
  const update = () => {
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      setActive(sections.length - 1);
      return;
    }
    const marker = window.scrollY + Math.min(window.innerHeight * .32, 230);
    let active = 0;
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top + window.scrollY <= marker) active = index;
    });
    setActive(active);
  };
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { update(); ticking = false; });
  }, { passive: true });
  window.addEventListener('resize', update);
  window.addEventListener('hashchange', update);
  links.forEach((link, index) => link.addEventListener('click', () => setActive(index)));
  update();
})();
