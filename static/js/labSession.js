// Lab work lives only in this page. Notebook entries are the only durable copy.
(() => {
  const values = new Map();
  const snapshotElement = document.getElementById('lab-notebook-state');
  if (snapshotElement) {
    try {
      const snapshot = JSON.parse(snapshotElement.textContent);
      if ((snapshot.version === 1 || snapshot.version === 2) && snapshot.storage) {
        for (const [key, value] of Object.entries(snapshot.storage)) {
          if (typeof value === 'string') values.set(key, value);
        }
      }
      if (snapshot.version === 2 && snapshot.model) {
        window.omnilabInitialWorkbench = snapshot.model;
        if (snapshot.model.lessons && typeof snapshot.model.lessons === 'object') {
          for (const key of ['measuredGlassware:v1', 'manualGlassware:v1', 'physicalTools:v1', 'experimentalApparatus:v1', 'measurementInstruments:v1']) {
            if (typeof snapshot.model.lessons[key] === 'string') values.set(key, snapshot.model.lessons[key]);
          }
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
      window.dispatchEvent(new CustomEvent('omnilab:lesson-state-changed', {detail: {key, value: next}}));
    },
    removeItem: key => {
      if (trackStorage && values.has(key)) markDirty();
      values.delete(key);
      window.dispatchEvent(new CustomEvent('omnilab:lesson-state-changed', {detail: {key, value: null}}));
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
