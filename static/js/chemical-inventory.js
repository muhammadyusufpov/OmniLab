(() => {
  const tiles = [...document.querySelectorAll('[data-category]')].filter(node => node.tagName === 'BUTTON');
  const cards = [...document.querySelectorAll('.chemical-card')];
  const search = document.getElementById('inventory-search');
  const count = document.getElementById('inventory-count');
  const empty = document.getElementById('inventory-empty');
  document.querySelectorAll('[data-structure-image]').forEach(image => {
    const showFallback = () => {
      image.hidden = true;
      image.nextElementSibling.hidden = false;
    };
    image.addEventListener('error', showFallback);
    if (image.complete && !image.naturalWidth) showFallback();
  });
  let category = 'all';
  function filter() {
    const query = search.value.trim().toLowerCase();
    let visible = 0;
    cards.forEach(card => {
      const classes = card.dataset.categories.split('|');
      const matches = (category === 'all' || classes.includes(category)) && card.dataset.search.includes(query);
      card.hidden = !matches;
      if (matches) visible++;
    });
    count.textContent = `Showing ${visible} of ${cards.length} entries${category === 'all' ? '.' : ` in ${category}.`}`;
    empty.hidden = visible !== 0;
  }
  tiles.forEach(tile => tile.addEventListener('click', () => {
    category = tile.dataset.category;
    tiles.forEach(item => { item.classList.toggle('active', item === tile); item.setAttribute('aria-pressed', String(item === tile)); });
    filter();
    document.getElementById('cards').scrollIntoView({behavior: 'smooth', block: 'start'});
  }));
  search.addEventListener('input', filter);
  function openLinkedCard() {
    if (!/^#chemical-[a-z0-9-]+$/i.test(location.hash)) return;
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    if (target.hidden) {
      category = 'all';
      search.value = '';
      tiles.forEach(item => {
        const active = item.dataset.category === 'all';
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      filter();
    }
    target.querySelector('details').open = true;
    target.scrollIntoView({block: 'start'});
  }
  window.addEventListener('hashchange', openLinkedCard);
  openLinkedCard();
})();
