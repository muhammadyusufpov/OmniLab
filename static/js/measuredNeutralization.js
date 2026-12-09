(() => {
  const sourceForm = document.getElementById('source-form');
  const transferForm = document.getElementById('transfer-form');
  const sourceSelect = document.getElementById('source-select');
  const sourceVessel = document.getElementById('source-vessel');
  const sourceVolume = sourceForm.querySelector('[name=volume_ml]');
  const error = document.getElementById('error');
  const actions = [];
  const field = (id) => document.getElementById(id);
  const fmt = (value, digits = 2) => Number(value).toFixed(digits);
  const renderAmountChart = (steps) => {
    const plot = field('amount-plot');
    const maxVolume = steps.length ? Number(steps.at(-1).total_volume_ml) : 0;
    const maxAmount = Math.max(0.01, ...steps.map((step) => Number(step.theoretical_nacl_g)));
    const x = (volume) => 48 + (Number(volume) / Math.max(1, maxVolume)) * 416;
    const y = (amount) => 176 - (Number(amount) / maxAmount) * 160;
    const points = [{volume: 0, amount: 0}, ...steps.map((step) => ({
      volume: step.total_volume_ml,
      amount: step.theoretical_nacl_g,
    }))];
    field('amount-line').setAttribute('points', points.map((point) => `${x(point.volume)},${y(point.amount)}`).join(' '));
    const markers = field('amount-points');
    markers.replaceChildren();
    steps.forEach((step) => {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      marker.setAttribute('cx', x(step.total_volume_ml));
      marker.setAttribute('cy', y(step.theoretical_nacl_g));
      marker.setAttribute('r', '5');
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `Transfer ${step.step}: ${fmt(step.total_volume_ml, 1)} mL in beaker, ${fmt(step.theoretical_nacl_g, 3)} g theoretical NaCl`;
      marker.append(title);
      markers.append(marker);
    });
    field('chart-y-max').textContent = `${fmt(maxAmount, 3)} g`;
    field('chart-x-max').textContent = `${fmt(maxVolume, 1)} mL`;
    field('chart-total').textContent = `${fmt(steps.at(-1)?.theoretical_nacl_g || 0, 3)} g`;
    field('chart-summary').textContent = steps.length
      ? `${steps.length} transfer${steps.length === 1 ? '' : 's'} recorded. Final calculated NaCl amount: ${fmt(steps.at(-1).theoretical_nacl_g, 3)} g.`
      : 'Transfer a solution to see the calculated amount change.';
    plot.setAttribute('aria-label', steps.length
      ? `Theoretical sodium chloride by total volume across ${steps.length} transfers. Final point: ${fmt(maxVolume, 1)} milliliters and ${fmt(steps.at(-1).theoretical_nacl_g, 3)} grams.`
      : 'No transfers yet. The theoretical sodium chloride amount is zero.');
  };
  const render = (result, preferredSource) => {
    sourceSelect.replaceChildren();
    result.sources.forEach((source) => {
      if (Number(source.remaining_ml) < 1) return;
      const option = document.createElement('option');
      option.value = source.source_id;
      option.textContent = `${source.vessel_label} · ${source.chemical}(aq) · ${fmt(source.molarity)} mol/L · ${fmt(source.remaining_ml, 1)} / ${fmt(source.capacity_ml, 0)} mL`;
      sourceSelect.append(option);
    });
    if (preferredSource && [...sourceSelect.options].some((option) => option.value === preferredSource)) sourceSelect.value = preferredSource;
    sourceSelect.disabled = sourceSelect.options.length === 0;
    transferForm.querySelector('[type=submit]').disabled = sourceSelect.disabled;
    field('source-balance').textContent = sourceSelect.disabled
      ? 'Load a known solution before transferring.'
      : sourceSelect.selectedOptions[0].textContent;
    const steps = field('steps');
    steps.replaceChildren();
    result.steps.forEach((step) => {
      const item = document.createElement('li');
      item.textContent = `${step.chemical}(aq) · ${fmt(step.volume_ml, 1)} mL · ${fmt(step.added_mmol)} mmol`;
      steps.append(item);
    });
    if (!result.steps.length) {
      const item = document.createElement('li');
      item.className = 'empty';
      item.textContent = 'The beaker is empty. Transfer a solution to begin.';
      steps.append(item);
    }
    const last = result.result;
    const volume = last ? Number(last.total_volume_ml) : 0;
    field('beaker-fill').style.height = `${volume / 250 * 100}%`;
    document.querySelector('.beaker').setAttribute('aria-label', `${fmt(volume, 1)} of 250 milliliters in beaker`);
    field('volume').textContent = `${fmt(volume, 1)} / 250 mL`;
    field('acid').textContent = `${fmt(last?.acid_mmol || 0)} mmol`;
    field('base').textContent = `${fmt(last?.base_mmol || 0)} mmol`;
    field('limiting').textContent = last?.limiting_reagent || '—';
    field('excess').textContent = last?.excess_reagent === 'none' ? 'None' : last ? `${last.excess_reagent} · ${fmt(last.excess_mmol)} mmol` : '—';
    field('salt').textContent = `${fmt(last?.theoretical_nacl_g || 0, 3)} g`;
    renderAmountChart(result.steps);
    field('apparatus-status').textContent = !last
      ? 'Transfer a solution before stirring. Heating, filtration, layer separation, and distillation have no validated effect here.'
      : result.apparatus?.stirred_since_last_transfer
        ? 'The solution was stirred after the last transfer. Stirring does not change the calculated amount.'
        : 'The solution has not been stirred since the last transfer. Heating, filtration, layer separation, and distillation are unsupported.';
  };
  const calculate = async (next, form) => {
    const response = await fetch(form.dataset.apiUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
      body: JSON.stringify({actions: next}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Calculation failed.');
    return data;
  };
  const submitAction = async (form, action) => {
    error.hidden = true;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      const result = await calculate([...actions, action], form);
      actions.push(action);
      const preferredSource = action.type === 'prepare' ? result.sources.at(-1).source_id : action.source_id;
      render(result, preferredSource);
    } catch (problem) {
      error.textContent = problem.message || 'Calculation failed. Try again.';
      error.hidden = false;
    } finally {
      submit.disabled = form === transferForm ? sourceSelect.disabled : false;
    }
  };
  sourceForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!sourceForm.reportValidity()) return;
    const values = new FormData(sourceForm);
    submitAction(sourceForm, {type: 'prepare', chemical: values.get('chemical'), vessel: values.get('vessel'), molarity: values.get('molarity'), volume_ml: values.get('volume_ml')});
  });
  sourceVessel.addEventListener('change', () => {
    const marked = sourceVessel.value === 'volumetric_flask';
    sourceVolume.value = marked ? '100' : '25';
    sourceVolume.readOnly = marked;
    field('source-vessel-hint').textContent = marked
      ? 'This flask accepts 100 mL at its single calibration mark. The model assumes a known concentration.'
      : sourceVessel.value === 'separatory_funnel'
        ? 'Holds and drains a known aqueous solution. Layer separation is not modeled.'
        : sourceVessel.value === 'distillation_flask'
          ? 'Holds and pours a known aqueous solution. Heating and distillation are not modeled.'
          : 'Use a known 0.01–1.00 mol/L solution. This bottle holds up to 100 mL.';
  });
  sourceSelect.addEventListener('change', () => {
    field('source-balance').textContent = sourceSelect.selectedOptions[0]?.textContent || 'Load a known solution before transferring.';
  });
  transferForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!transferForm.reportValidity()) return;
    const values = new FormData(transferForm);
    submitAction(transferForm, {type: 'transfer', source_id: values.get('source_id'), volume_ml: values.get('volume_ml')});
  });
  document.querySelectorAll('[data-apparatus]').forEach((button) => {
    button.addEventListener('click', () => {
      submitAction(sourceForm, {type: button.dataset.apparatus});
    });
  });
  field('reset').addEventListener('click', () => {
    actions.length = 0;
    error.hidden = true;
    render({sources: [], steps: [], result: null});
  });
})();
