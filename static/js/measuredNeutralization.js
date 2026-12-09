(() => {
  const sourceForm = document.getElementById('source-form');
  const transferForm = document.getElementById('transfer-form');
  const sourceSelect = document.getElementById('source-select');
  const destinationSelect = document.getElementById('destination-select');
  const beakerSelect = document.getElementById('beaker-select');
  let currentResult = null;
  let reviewStep = null;
  const sourceVessel = document.getElementById('source-vessel');
  const sourceVolume = sourceForm.querySelector('[name=volume_ml]');
  const error = document.getElementById('error');
  const actions = [];
  const notebookForm = document.getElementById('notebook-form');
  const startedAt = Date.now();
  const field = (id) => document.getElementById(id);
  const fmt = (value, digits = 2) => Number(value).toFixed(digits);
  const renderAmountChart = (steps) => {
    const plot = field('amount-plot');
    const maxVolume = steps.length ? Math.max(...steps.map((step) => Number(step.total_volume_ml))) : 0;
    const maxAmount = Math.max(0.01, ...steps.map((step) => Number(step.theoretical_nacl_g)));
    const x = (index) => 48 + index / Math.max(1, steps.length) * 416;
    const y = (amount) => 176 - (Number(amount) / maxAmount) * 160;
    const points = [{volume: 0, amount: 0}, ...steps.map((step) => ({
      volume: step.total_volume_ml,
      amount: step.theoretical_nacl_g,
    }))];
    field('amount-line').setAttribute('points', points.map((point, index) => `${x(index)},${y(point.amount)}`).join(' '));
    const markers = field('amount-points');
    markers.replaceChildren();
    steps.forEach((step, index) => {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      marker.setAttribute('cx', x(index + 1));
      marker.setAttribute('cy', y(step.theoretical_nacl_g));
      marker.setAttribute('r', '5');
      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = `Transfer ${step.step}: ${fmt(step.total_volume_ml, 1)} mL in beaker, ${fmt(step.theoretical_nacl_g, 3)} g theoretical NaCl`;
      marker.append(title);
      markers.append(marker);
    });
    field('chart-y-max').textContent = `${fmt(maxAmount, 3)} g`;
    field('chart-x-max').textContent = `${steps.length} steps`;
    field('chart-total').textContent = `${fmt(steps.at(-1)?.theoretical_nacl_g || 0, 3)} g`;
    field('chart-summary').textContent = steps.length
      ? `${steps.length} transfer${steps.length === 1 ? '' : 's'} recorded. Final calculated NaCl amount: ${fmt(steps.at(-1).theoretical_nacl_g, 3)} g.`
      : 'Transfer a solution to see the calculated amount change.';
    plot.setAttribute('aria-label', steps.length
      ? `Theoretical sodium chloride across ${steps.length} transfers. Final point: ${fmt(maxVolume, 1)} milliliters and ${fmt(steps.at(-1).theoretical_nacl_g, 3)} grams.`
      : 'No transfers yet. The theoretical sodium chloride amount is zero.');
  };
  const renderReagentsChart = (steps) => {
    const maxVolume = Math.max(0, ...steps.map((step) => Number(step.total_volume_ml)));
    const maxAmount = Math.max(0.1, ...steps.flatMap((step) => [Number(step.acid_mmol), Number(step.base_mmol)]));
    const x = (volume) => 48 + (Number(volume) / Math.max(1, maxVolume)) * 416;
    const y = (amount) => 176 - (Number(amount) / maxAmount) * 160;
    for (const [key, property, name] of [['acid', 'acid_mmol', 'HCl'], ['base', 'base_mmol', 'NaOH']]) {
      const points = [{volume: 0, amount: 0}, ...steps.map((step) => ({volume: step.total_volume_ml, amount: step[property]}))];
      field(`${key}-line`).setAttribute('points', points.map((point) => `${x(point.volume)},${y(point.amount)}`).join(' '));
      const markers = field(`${key}-points`);
      markers.replaceChildren();
      steps.forEach((step) => {
        const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        marker.setAttribute('cx', x(step.total_volume_ml));
        marker.setAttribute('cy', y(step[property]));
        marker.setAttribute('r', '4');
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `Transfer ${step.step}: ${fmt(step.total_volume_ml, 1)} mL in beaker, ${fmt(step[property])} mmol ${name} in beaker`;
        marker.append(title);
        markers.append(marker);
      });
    }
    field('reagents-y-max').textContent = `${fmt(maxAmount)} mmol`;
    field('reagents-x-max').textContent = `${fmt(maxVolume, 1)} mL`;
    const last = steps.at(-1);
    field('reagents-summary').textContent = last
      ? `${fmt(last.acid_mmol)} mmol HCl and ${fmt(last.base_mmol)} mmol NaOH in the selected beaker after ${steps.length} transfers.`
      : 'Transfer a solution to compare the amounts added.';
    field('reagents-plot').setAttribute('aria-label', last
      ? `Recorded reagents by selected beaker volume across ${steps.length} transfers. Final amounts: ${fmt(last.acid_mmol)} millimoles HCl and ${fmt(last.base_mmol)} millimoles NaOH at ${fmt(last.total_volume_ml, 1)} milliliters.`
      : 'No transfers yet. No reagents have been added.');
  };
  const render = (result, preferredSource) => {
    currentResult = result;
    if (notebookForm) notebookForm.querySelector('[type=submit]').disabled = !result.steps.length;
    sourceSelect.replaceChildren();
    result.sources.forEach((source) => {
      if (Number(source.remaining_ml) < 1) return;
      const option = document.createElement('option');
      option.value = source.source_id;
      option.textContent = `${source.vessel_label} · ${source.chemical}(aq) · ${fmt(source.molarity)} mol/L · ${fmt(source.remaining_ml, 1)} / ${fmt(source.capacity_ml, 0)} mL`;
      sourceSelect.append(option);
    });
    Object.entries(result.beakers || {}).forEach(([id, beaker]) => {
      if (Number(beaker.volume_ml) < 1 || id === destinationSelect.value) return;
      const option = document.createElement('option');
      option.value = id;
      option.textContent = `Beaker ${id.slice(1).replace('1', 'A').replace('2', 'B').replace('3', 'C')} · ${fmt(beaker.volume_ml, 1)} mL`;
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
    (result.actions || []).forEach((step, index) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'step-review';
      button.textContent = step.type === 'prepare' ? `Load ${fmt(step.volume_ml, 1)} mL in source ${step.source_id}`
        : step.type === 'transfer' ? `Move ${fmt(step.volume_ml, 1)} mL from ${step.source_id} to ${step.destination_id}` : 'Stir solution';
      button.addEventListener('click', () => { reviewStep = index; renderView(); });
      item.append(button);
      steps.append(item);
    });
    if (!(result.actions || []).length) {
      const item = document.createElement('li');
      item.className = 'empty';
      item.textContent = 'Prepare a solution to begin.';
      steps.append(item);
    }
    renderView();
  };
  const renderView = () => {
    const result = currentResult;
    const selected = beakerSelect.value;
    const actionsShown = reviewStep === null ? result.actions || [] : (result.actions || []).slice(0, reviewStep + 1);
    const beakers = actionsShown.length ? actionsShown.at(-1).beakers : result.beakers || {};
    const vessel = beakers?.[selected];
    const acid = Number(vessel?.acid_mmol || 0);
    const base = Number(vessel?.base_mmol || 0);
    const amount = Math.min(acid, base);
    const last = vessel && Number(vessel.volume_ml) > 0 ? {
      ...vessel,
      total_volume_ml: vessel.volume_ml,
      limiting_reagent: amount === 0 ? 'none yet' : acid < base ? 'HCl' : base < acid ? 'NaOH' : 'equal amounts',
      excess_reagent: acid === base ? 'none' : acid > base ? 'HCl' : 'NaOH',
      excess_mmol: Math.abs(acid - base),
    } : null;
    const volume = last ? Number(last.total_volume_ml) : 0;
    field('beaker-fill').style.height = `${volume / 250 * 100}%`;
    document.querySelector('.beaker').setAttribute('aria-label', `${fmt(volume, 1)} of 250 milliliters in beaker ${selected}`);
    field('volume').textContent = `${fmt(volume, 1)} / 250 mL`;
    field('acid').textContent = `${fmt(last?.acid_mmol || 0)} mmol`;
    field('base').textContent = `${fmt(last?.base_mmol || 0)} mmol`;
    field('limiting').textContent = last?.limiting_reagent || '—';
    field('excess').textContent = last?.excess_reagent === 'none' ? 'None' : last ? `${last.excess_reagent} · ${fmt(last.excess_mmol)} mmol` : '—';
    field('salt').textContent = `${fmt(last?.theoretical_nacl_g || 0, 3)} g`;
    const chartSteps = actionsShown.filter((step) => step.type === 'transfer' && (step.source_id === selected || step.destination_id === selected)).map((step, index) => ({
      step: index + 1, total_volume_ml: step.beakers[selected].volume_ml,
      theoretical_nacl_g: step.beakers[selected].theoretical_nacl_g,
      acid_mmol: step.beakers[selected].acid_mmol,
      base_mmol: step.beakers[selected].base_mmol,
    }));
    renderAmountChart(chartSteps);
    renderReagentsChart(chartSteps);
    field('chart-summary').textContent = `${chartSteps.length} transfer steps for beaker ${selected.slice(1)}. Select a step to review its state.`;
    field('steps').querySelectorAll('.step-review').forEach((button, index) => {
      button.setAttribute('aria-current', reviewStep === index ? 'step' : 'false');
    });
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
      reviewStep = null;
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
  destinationSelect.addEventListener('change', () => render(currentResult || {sources: [], beakers: {}, actions: []}));
  beakerSelect.addEventListener('change', renderView);
  transferForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!transferForm.reportValidity()) return;
    const values = new FormData(transferForm);
    submitAction(transferForm, {type: 'transfer', source_id: values.get('source_id'), destination_id: values.get('destination_id'), volume_ml: values.get('volume_ml')});
  });
  document.querySelectorAll('[data-apparatus]').forEach((button) => {
    button.addEventListener('click', () => {
      submitAction(sourceForm, {type: button.dataset.apparatus});
    });
  });
  field('reset').addEventListener('click', () => {
    actions.length = 0;
    reviewStep = null;
    error.hidden = true;
    render({sources: [], steps: [], actions: [], beakers: {b1: {volume_ml: '0'}, b2: {volume_ml: '0'}, b3: {volume_ml: '0'}}, result: null});
  });
  field('reset').click();
  if (notebookForm) {
    const dateField = notebookForm.querySelector('[name=date]');
    if (!dateField.value) dateField.value = new Date().toLocaleDateString('en-CA');
    notebookForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!notebookForm.reportValidity()) return;
      const button = notebookForm.querySelector('[type=submit]');
      const status = field('notebook-status');
      button.disabled = true;
      status.textContent = 'Saving…';
      const values = new FormData(notebookForm);
      const duration = Number(values.get('duration_minutes')) || Math.ceil((Date.now() - startedAt) / 60000);
      try {
        const response = await fetch(notebookForm.dataset.apiUrl, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'X-CSRFToken': values.get('csrfmiddlewaretoken')},
          body: JSON.stringify({notebook_id: notebookForm.dataset.notebookId ? Number(notebookForm.dataset.notebookId) : null,
            title: values.get('title'), date: values.get('date'), duration_minutes: duration,
            observation: values.get('observation'), conclusion: values.get('conclusion'), notes: values.get('notes'), actions}),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not save notebook.');
        notebookForm.dataset.notebookId = String(data.id);
        status.replaceChildren(document.createTextNode('Saved. '));
        const link = document.createElement('a');
        link.href = data.dashboard_url + '#notebooks';
        link.textContent = 'View notebooks';
        status.append(link);
      } catch (problem) {
        status.textContent = problem.message || 'Could not save notebook.';
      } finally {
        button.disabled = !currentResult?.steps?.length;
      }
    });
  }
  const saved = document.getElementById('notebook-actions');
  if (saved) {
    try {
      const restored = JSON.parse(saved.textContent);
      calculate(restored, sourceForm).then((result) => {
        actions.push(...restored);
        render(result);
      }).catch(() => {
        error.textContent = 'This notebook could not be reopened.';
        error.hidden = false;
      });
    } catch (_) {
      error.textContent = 'This notebook could not be reopened.';
      error.hidden = false;
    }
  }
})();
