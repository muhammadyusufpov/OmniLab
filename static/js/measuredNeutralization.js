(() => {
  const sourceForm = document.getElementById('source-form');
  const transferForm = document.getElementById('transfer-form');
  const sourceSelect = document.getElementById('source-select');
  const error = document.getElementById('error');
  const actions = [];
  const field = (id) => document.getElementById(id);
  const fmt = (value, digits = 2) => Number(value).toFixed(digits);
  const render = (result, preferredSource) => {
    sourceSelect.replaceChildren();
    result.sources.forEach((source) => {
      if (Number(source.remaining_ml) < 1) return;
      const option = document.createElement('option');
      option.value = source.source_id;
      option.textContent = `${source.chemical}(aq) · ${fmt(source.molarity)} mol/L · ${fmt(source.remaining_ml, 1)} mL left`;
      sourceSelect.append(option);
    });
    if (preferredSource && [...sourceSelect.options].some((option) => option.value === preferredSource)) sourceSelect.value = preferredSource;
    sourceSelect.disabled = sourceSelect.options.length === 0;
    transferForm.querySelector('[type=submit]').disabled = sourceSelect.disabled;
    field('source-balance').textContent = sourceSelect.disabled ? 'Prepare a solution before transferring.' : 'The source balance updates after each measured transfer.';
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
    field('apparatus-status').textContent = !last
      ? 'Transfer a solution before stirring. Heating and filtration have no validated effect here.'
      : result.apparatus?.stirred_since_last_transfer
        ? 'The solution was stirred after the last transfer. Stirring does not change the calculated amount.'
        : 'The solution has not been stirred since the last transfer. Heating and filtration have no validated effect here.';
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
    submitAction(sourceForm, {type: 'prepare', chemical: values.get('chemical'), molarity: values.get('molarity'), volume_ml: values.get('volume_ml')});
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
