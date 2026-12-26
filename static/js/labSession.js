// Lab work lives only in this page. Notebook entries are the only durable copy.
(() => {
  const values = new Map();
  const snapshotElement = document.getElementById('lab-notebook-state');
  if (snapshotElement) {
    try {
      const snapshot = JSON.parse(snapshotElement.textContent);
      if (snapshot.version === 1 && snapshot.storage) {
        for (const [key, value] of Object.entries(snapshot.storage)) {
          if (typeof value === 'string') values.set(key, value);
        }
      }
    } catch (_) { /* An invalid notebook opens an empty lab. */ }
  }
  let dirty = false;
  const markDirty = () => {
    dirty = true;
  };
  let trackStorage = false;
  window.addEventListener('load', () => { trackStorage = true; }, {once: true});
  window.omnilabLabStorage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => {
      const next = String(value);
      if (trackStorage && values.get(key) !== next) markDirty();
      values.set(key, next);
    },
    removeItem: key => {
      if (trackStorage && values.has(key)) markDirty();
      values.delete(key);
    },
  };
  window.omnilabMarkLabDirty = markDirty;
  window.omnilabMarkLabSaved = () => { dirty = false; };
  // Controls and input focus do not change an experiment. Storage writes and
  // explicit actions mark it dirty only after the action actually succeeds.
  let internalNavigation = false;
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
        || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin) return;
    internalNavigation = true;
    setTimeout(() => { internalNavigation = false; }, 0);
  }, true);
  window.addEventListener('beforeunload', event => {
    if (!dirty || internalNavigation || !window.omnilabHasActiveExperiment?.()) return;
    event.preventDefault();
    event.returnValue = '';
  });
})();
