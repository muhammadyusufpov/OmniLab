(() => {
  const byId = (id) => document.getElementById(id);
  const panel = byId('volumetric-preparation');
  const parent = byId('measured-glassware');
  const key = 'volumetricPreparation:v1';
  const groundSampleKey = 'groundNaClSample:v1';
  const actions = [];
  let selected = false;
  let busy = false;

  function hasGroundSample() {
    try {
      const sample = JSON.parse(window.omnilabLabStorage.getItem(groundSampleKey) || 'null');
      return sample?.chemical === 'NaCl' && sample.mass_g === 0.6 && sample.form === 'powder';
    } catch (_) { return false; }
  }

  function save() {
    try { window.omnilabLabStorage.setItem(key, JSON.stringify(actions)); }
    catch (_) { /* Storage can be blocked without breaking this exercise. */ }
  }

  function clear() {
    actions.length = 0;
    try { window.omnilabLabStorage.removeItem(key); } catch (_) { /* Optional storage. */ }
    if (selected) render({stage: 0});
  }

  function render(result) {
    const stage = result.stage;
    byId('volumetric-add-sample').disabled = busy || stage !== 0;
    byId('volumetric-add-water').disabled = busy || stage !== 1;
    byId('volumetric-dissolve').disabled = busy || stage !== 2;
    byId('volumetric-fill-mark').disabled = busy || stage !== 3;
    byId('volumetric-sample-mass').disabled = stage !== 0;
    byId('volumetric-use-ground-sample').hidden = stage !== 0 || !hasGroundSample();
    byId('volumetric-use-ground-sample').disabled = busy;
    byId('volumetric-water-volume').disabled = stage !== 1;
    const messages = [
      'Empty flask. Add a measured solid sodium chloride sample.',
      `${result.sample_mass_g} g ${actions[0]?.source === 'ground_sample' ? 'ground ' : ''}NaCl in the flask. Add water.`,
      `${result.sample_mass_g} g NaCl with ${result.water_added_ml} mL added water. Dissolve the sample.`,
      `NaCl dissolved. Fill to the single 100 mL mark and mix.`,
      `Homogeneous NaCl solution at 100 mL · calculated concentration ${result.molarity_mol_l} mol/L.`,
    ];
    byId('volumetric-state').textContent = messages[stage];
    if (!selected) return;
    byId('current-mixture').textContent = stage === 4
      ? `Volumetric Flask · NaCl solution · 100 mL · ${result.molarity_mol_l} mol/L`
      : stage >= 1 ? `Volumetric Flask · NaCl preparation, step ${stage} of 4` : 'Volumetric Flask · empty';
    window.omnilabMeasuredSource = stage >= 2
      ? {type: 'Volumetric Flask', volume_ml: stage === 4 ? 100 : Number(result.water_added_ml), capacity_ml: 100}
      : null;
  }

  async function act(action) {
    if (!selected || busy) return;
    busy = true;
    byId('measured-glassware-error').hidden = true;
    render({stage: actions.length, sample_mass_g: actions[0]?.mass_g, water_added_ml: actions[1]?.volume_ml});
    try {
      const response = await fetch(parent.dataset.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': byId('measured-glassware-prepare').querySelector('[name=csrfmiddlewaretoken]').value},
        body: JSON.stringify({flask_actions: [...actions, action]}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'This flask step could not run.');
      actions.push(action);
      if (action.source === 'ground_sample') {
        try { window.omnilabLabStorage.removeItem(groundSampleKey); } catch (_) { /* Optional storage. */ }
      }
      save();
      busy = false;
      render(result);
    } catch (error) {
      busy = false;
      const status = byId('measured-glassware-error');
      status.textContent = error.message || 'This flask step could not run.';
      status.hidden = false;
      const current = await readCurrent();
      render(current);
    }
  }

  async function readCurrent() {
    if (!actions.length) return {stage: 0};
    try {
      const response = await fetch(parent.dataset.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': byId('measured-glassware-prepare').querySelector('[name=csrfmiddlewaretoken]').value},
        body: JSON.stringify({flask_actions: actions}),
      });
      if (response.ok) return response.json();
    } catch (_) { /* A failed replay leaves the exercise ready to reset. */ }
    clear();
    return {stage: 0};
  }

  window.addEventListener('omnilab:glassware-selected', async (event) => {
    selected = event.detail.type === 'Volumetric Flask';
    panel.hidden = !selected;
    if (!selected) {
      byId('measured-glassware-boundary').textContent = 'Only HCl and NaOH are modeled. Values are calculated learning aids, not measured observations.';
      return;
    }
    byId('measured-glassware-title').textContent = 'Prepare a solution to the mark';
    byId('measured-glassware-tool').textContent = 'Add solid NaCl, add water, dissolve, then fill to the 100 mL mark. This is an idealized learning exercise.';
    byId('measured-glassware-prepare').hidden = true;
    byId('measured-vessels').hidden = true;
    byId('measured-glassware-transfer').hidden = true;
    byId('measured-sequence').hidden = true;
    byId('measured-glassware-boundary').textContent = 'Calculated learning aid. Do not use this as a physical lab procedure or without supervision.';
    const current = await readCurrent();
    if (selected) render(current);
  });

  byId('volumetric-add-sample').addEventListener('click', () => {
    const input = byId('volumetric-sample-mass');
    if (input.reportValidity()) act({type: 'add_sample', chemical: 'NaCl', mass_g: input.value});
  });
  byId('volumetric-use-ground-sample').addEventListener('click', () => {
    if (hasGroundSample()) act({type: 'add_sample', chemical: 'NaCl', mass_g: '0.6', source: 'ground_sample'});
  });
  window.addEventListener('omnilab:ground-sample-ready', () => { if (selected) readCurrent().then(render); });
  byId('volumetric-add-water').addEventListener('click', () => {
    const input = byId('volumetric-water-volume');
    if (input.reportValidity()) act({type: 'add_water', volume_ml: input.value});
  });
  byId('volumetric-dissolve').addEventListener('click', () => act({type: 'dissolve'}));
  byId('volumetric-fill-mark').addEventListener('click', () => act({type: 'fill_to_mark'}));
  byId('measured-glassware-reset').addEventListener('click', () => { if (selected) clear(); });
  render({stage: 0});
  document.addEventListener('DOMContentLoaded', async () => {
    let stored;
    try { stored = JSON.parse(window.omnilabLabStorage.getItem(key) || 'null'); } catch (_) { return; }
    if (!Array.isArray(stored) || !stored.length || stored.length > 4) return;
    for (let attempt = 0; attempt < 50 && typeof window.selectGlassware !== 'function'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (typeof window.selectGlassware !== 'function' || selected) return;
    actions.push(...stored);
    window.selectGlassware('Volumetric Flask');
  });
})();
