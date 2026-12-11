(() => {
  const vessels = {
    'Reagent Bottle': {id: 'reagent_bottle', capacity: 100},
    'Volumetric Flask': {id: 'volumetric_flask', capacity: 100, fixed: 100},
    'Separatory Funnel': {id: 'separatory_funnel', capacity: 100},
    'Distillation Flask': {id: 'distillation_flask', capacity: 100},
    'Round Bottom Flask': {id: 'round_bottom_flask', capacity: 100},
    'Florence Flask': {id: 'florence_flask', capacity: 100},
    'Dropping Funnel': {id: 'dropping_funnel', capacity: 50},
    'Sample Vial': {id: 'sample_vial', capacity: 25},
  };
  const limits = {
    'Evaporating Dish': 'Evaporation needs a validated heat and mass model. This tool cannot change the solution result yet.',
    'Crucible': 'Heating a solid needs a validated heat and material model. This tool cannot change the result yet.',
    'Mortar and Pestle': 'Crushing needs a supported solid sample. This lesson models only aqueous HCl and NaOH.',
    'Condenser': 'Condensation needs a validated vapor model. This tool cannot change the result yet.',
    'Gas Collection Jar': 'Gas collection needs a supported gas source. This lesson produces no modeled gas.',
    'Petri Dish': 'This lesson has no validated small-sample observation for a Petri dish.',
    'Desiccator': 'Drying needs a supported moisture model. This tool cannot change the result yet.',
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
    const displayedSource = result.sources.find((source) => source.source_id === sourceSelect.value);
    window.omnilabMeasuredSource = displayedSource
      ? {type: selected.label, volume_ml: Number(displayedSource.remaining_ml), capacity_ml: Number(displayedSource.capacity_ml)}
      : null;
    const mixture = byId('current-mixture');
    if (mixture && selected) {
      mixture.textContent = displayedSource
        ? `${displayedSource.vessel_label} · ${displayedSource.chemical} ${displayedSource.remaining_ml} mL left`
        : `${selected.label} · empty`;
    }
    byId('measured-glassware-transfer').hidden = result.sources.length === 0;
    byId('measured-glassware-pour').disabled = !result.sources.some((source) => Number(source.remaining_ml) >= 1);
    const beaker = result.beakers.b1;
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: beaker}));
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
    window.omnilabMeasuredSource = null;
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: null}));
    sourceSelect.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
    error.hidden = true;
    for (const button of panel.querySelectorAll('button')) button.disabled = false;
    selected = vessels[event.detail.type] || null;
    if (selected) selected.label = event.detail.type;
    panel.hidden = !event.detail.type || ['Mortar and Pestle', 'Petri Dish', 'Desiccator'].includes(event.detail.type);
    form.hidden = !selected;
    byId('measured-glassware-reset').hidden = !selected;
    if (!event.detail.type) return;
    byId('measured-glassware-title').textContent = selected ? 'Measure a neutralization' : 'Tool boundary';
    byId('measured-glassware-tool').textContent = selected
      ? `${event.detail.type} · hold and transfer a modeled HCl or NaOH solution. Volume and result come from the calculation below; the canvas is a visual aid. Heating, separation and distillation are not modeled.`
      : limits[event.detail.type] || 'No validated action is available for this tool.';
    if (!selected) return;
    volumeInput.max = String(selected.capacity);
    volumeInput.value = String(selected.fixed || selected.capacity);
    volumeInput.readOnly = Boolean(selected.fixed);
    amountInput.max = String(selected.id === 'dropping_funnel' ? 5 : selected.capacity);
    amountInput.value = String(Math.min(10, Number(amountInput.max)));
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
  sourceSelect.addEventListener('change', () => {
    const source = current?.sources.find((item) => item.source_id === sourceSelect.value);
    if (source) {
      byId('current-mixture').textContent = `${source.vessel_label} · ${source.chemical} ${source.remaining_ml} mL left`;
      window.omnilabMeasuredSource = {type: selected.label, volume_ml: Number(source.remaining_ml), capacity_ml: Number(source.capacity_ml)};
    }
  });
  byId('measured-glassware-reset').addEventListener('click', () => {
    generation += 1;
    actions.length = 0;
    current = null;
    window.omnilabMeasuredSource = null;
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: null}));
    error.hidden = true;
    sourceSelect.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
    if (selected) byId('current-mixture').textContent = `${selected.label} · empty`;
  });
})();
