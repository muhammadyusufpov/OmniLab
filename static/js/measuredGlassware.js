(() => {
  const vessels = {
    'Reagent Bottle': {id: 'reagent_bottle', capacity: 100},
    'Volumetric Flask': {id: 'volumetric_flask', capacity: 100, fixed: 100},
    'Separatory Funnel': {id: 'separatory_funnel', capacity: 100},
    'Distillation Flask': {id: 'distillation_flask', capacity: 100},
  };
  const byId = (id) => document.getElementById(id);
  const panel = byId('measured-glassware');
  const form = byId('measured-glassware-prepare');
  const volumeInput = form.elements.namedItem('volume_ml');
  const sourceSelect = byId('measured-glassware-source');
  const amountInput = byId('measured-glassware-amount');
  const error = byId('measured-glassware-error');
  const actions = [];
  let selected = null;
  let current = null;
  let generation = 0;

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function render(result) {
    current = result;
    const previous = sourceSelect.value;
    sourceSelect.replaceChildren();
    result.sources.forEach((source) => {
      const option = document.createElement('option');
      option.value = source.source_id;
      option.textContent = `${source.chemical} · ${source.remaining_ml} mL in ${source.vessel_label}`;
      option.disabled = Number(source.remaining_ml) < 1;
      sourceSelect.append(option);
    });
    if (result.sources.some((source) => source.source_id === previous && Number(source.remaining_ml) >= 1)) {
      sourceSelect.value = previous;
    } else {
      const firstAvailable = result.sources.find((source) => Number(source.remaining_ml) >= 1);
      if (firstAvailable) sourceSelect.value = firstAvailable.source_id;
    }
    byId('measured-glassware-transfer').hidden = result.sources.length === 0;
    byId('measured-glassware-pour').disabled = !result.sources.some((source) => Number(source.remaining_ml) >= 1);
    const beaker = result.beakers.b1;
    const output = byId('measured-glassware-result');
    output.textContent = Number(beaker.volume_ml) > 0
      ? `Beaker: ${beaker.volume_ml} mL · HCl ${beaker.acid_mmol} mmol · NaOH ${beaker.base_mmol} mmol · theoretical NaCl ${beaker.theoretical_nacl_g} g.`
      : 'Beaker: empty. Prepare and transfer a solution.';
  }

  async function act(action) {
    const actionGeneration = generation;
    error.hidden = true;
    if (actions.length >= 24) {
      showError('This exercise supports up to 24 preparation and transfer actions. Reset to start again.');
      return;
    }
    for (const button of panel.querySelectorAll('button')) button.disabled = true;
    try {
      const response = await fetch(panel.dataset.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value,
        },
        body: JSON.stringify({actions: [...actions, action]}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The measured action could not run.');
      if (actionGeneration !== generation) return;
      actions.push(action);
      render(result);
    } catch (reason) {
      if (actionGeneration === generation) showError(reason.message || 'The measured action could not run.');
    } finally {
      if (actionGeneration === generation) {
        for (const button of panel.querySelectorAll('button')) button.disabled = false;
        byId('measured-glassware-pour').disabled = !current || !current.sources.some((source) => Number(source.remaining_ml) >= 1);
      }
    }
  }

  window.addEventListener('omnilab:glassware-selected', (event) => {
    generation += 1;
    actions.length = 0;
    current = null;
    sourceSelect.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
    error.hidden = true;
    for (const button of panel.querySelectorAll('button')) button.disabled = false;
    selected = vessels[event.detail.type] || null;
    panel.hidden = !selected;
    if (!selected) return;
    byId('measured-glassware-tool').textContent = `${event.detail.type} · prepare and transfer a measured solution. The canvas shows the tool, while the values below track its contents.`;
    volumeInput.max = String(selected.capacity);
    volumeInput.value = String(selected.fixed || 100);
    volumeInput.readOnly = Boolean(selected.fixed);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!selected || !form.reportValidity()) return;
    const values = new FormData(form);
    act({type: 'prepare', vessel: selected.id, chemical: values.get('chemical'),
      molarity: values.get('molarity'), volume_ml: values.get('volume_ml')});
  });
  byId('measured-glassware-pour').addEventListener('click', () => {
    if (!current || !amountInput.reportValidity() || !sourceSelect.value) return;
    act({type: 'transfer', source_id: sourceSelect.value, destination_id: 'b1', volume_ml: amountInput.value});
  });
  byId('measured-glassware-reset').addEventListener('click', () => {
    generation += 1;
    actions.length = 0;
    current = null;
    error.hidden = true;
    sourceSelect.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
  });
})();
