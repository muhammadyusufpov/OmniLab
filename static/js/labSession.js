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
    const status = document.getElementById('save-chemicals-status');
    if (status && !status.textContent) status.textContent = 'Unsaved work. Save before leaving.';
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
  document.addEventListener('click', event => {
    if (event.target.closest('#chem-matrix-target button, #sub-panel-apparatus button, #glassware-grid button, #measurement-grid button, #measurement-workbench button, #experimental-grid button, #experimental-workbench button, #manual-tool button, #measured-glassware button, #add-second-vessel, #transfer-first-second, #transfer-second-first, #btn-fire-analysis')) markDirty();
    if (event.target.closest('#btn-reset-lab') && values.size) markDirty();
  }, true);
  document.addEventListener('input', event => {
    if (event.target.closest('#measurement-workbench, #experimental-workbench, #manual-tool, #measured-glassware')) markDirty();
  }, true);
  document.getElementById('canvas-zone')?.addEventListener('drop', markDirty, true);
  window.addEventListener('beforeunload', event => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = '';
  });
})();
