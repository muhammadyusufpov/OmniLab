(() => {
  const form = document.getElementById('addition-form');
  const error = document.getElementById('error');
  const additions = [];
  const field = (id) => document.getElementById(id);
  const fmt = (value, digits = 2) => Number(value).toFixed(digits);
  const render = (result) => {
    const steps = field('steps');
    steps.replaceChildren();
    result.steps.forEach((step) => {
      const item = document.createElement('li');
      item.textContent = `${step.step}. ${step.chemical}(aq) · ${fmt(step.volume_ml, 1)} mL at ${fmt(step.molarity)} mol/L · ${fmt(step.added_mmol)} mmol`;
      steps.append(item);
    });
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
  };
  const calculate = async (next) => {
    const response = await fetch(form.dataset.apiUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
      body: JSON.stringify({additions: next}),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Calculation failed.');
    return data;
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.hidden = true;
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    const values = new FormData(form);
    const next = [...additions, {
      chemical: values.get('chemical'), molarity: values.get('molarity'), volume_ml: values.get('volume_ml'),
    }];
    try {
      const result = await calculate(next);
      additions.push(next[next.length - 1]);
      render(result);
    } catch (problem) {
      error.textContent = problem.message || 'Calculation failed. Try again.';
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
  field('reset').addEventListener('click', () => {
    additions.length = 0;
    error.hidden = true;
    render({steps: [], result: null});
    const item = document.createElement('li');
    item.className = 'empty';
    item.textContent = 'The beaker is empty. Add a solution to begin.';
    field('steps').append(item);
  });
})();
