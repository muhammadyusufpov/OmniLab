(() => {
  const form = document.getElementById('mixture-form');
  const actions = [];
  const byId = (id) => document.getElementById(id);
  const display = (value, unit) => `${Number(value).toFixed(1)} ${unit}`;
  const render = (result) => {
    const sourceWater = Number(result.source.water_ml);
    const sourceSand = Number(result.source.sand_g);
    const filtrate = Number(result.filtrate_water_ml);
    const residue = Number(result.retained_sand_g);
    const prepared = result.stage !== 'empty';
    byId('source-water').style.height = `${sourceWater}%`;
    byId('source-sand').style.height = sourceSand ? '14px' : '0';
    byId('filtrate-water').style.height = `${filtrate}%`;
    byId('residue').style.height = residue ? '14px' : '0';
    byId('paper').classList.toggle('active', result.stage === 'ready_to_pour' || result.stage === 'filtered');
    byId('source-reading').textContent = `${display(sourceWater, 'mL')} water · ${display(sourceSand, 'g')} sand`;
    byId('filtrate-reading').textContent = `${display(filtrate, 'mL')} water`;
    byId('filtrate').textContent = display(filtrate, 'mL');
    byId('retained').textContent = display(residue, 'g');
    byId('water-ledger').textContent = display(result.initial_water_ml, 'mL');
    byId('sand-ledger').textContent = display(result.initial_sand_g, 'g');
    document.querySelector('.separation-scene').setAttribute('aria-label', `${display(sourceWater, 'mL')} water and ${display(sourceSand, 'g')} sand in source; ${display(filtrate, 'mL')} water in receiver; ${display(residue, 'g')} sand on paper.`);
    byId('place-filter').disabled = result.stage !== 'prepared';
    byId('pour').disabled = result.stage !== 'ready_to_pour';
    form.querySelector('[type=submit]').disabled = prepared;
    form.querySelectorAll('input[type=number]').forEach((input) => { input.readOnly = prepared; });
    byId('stage').textContent = ({empty: 'Prepare the mixture to start.', prepared: 'The mixture is ready. Place filter paper in the funnel.', ready_to_pour: 'The filter is ready. Pour the mixture.', filtered: 'Separation complete. Water is in the receiver; sand remains on the paper.'})[result.stage];
    const steps = byId('steps');
    steps.replaceChildren();
    if (!result.history.length) {
      const item = document.createElement('li'); item.className = 'empty'; item.textContent = 'Measure a mixture to begin.'; steps.append(item);
    }
    result.history.forEach((step) => { const item = document.createElement('li'); item.textContent = step; steps.append(item); });
  };
  const act = async (action) => {
    byId('error').hidden = true;
    try {
      const response = await fetch(form.dataset.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
        body: JSON.stringify({actions: [...actions, action]}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The action could not run.');
      actions.push(action);
      render(result);
    } catch (error) {
      byId('error').textContent = error.message || 'The action could not run.';
      byId('error').hidden = false;
    }
  };
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = new FormData(form);
    act({type: 'prepare', water_ml: values.get('water_ml'), sand_g: values.get('sand_g')});
  });
  byId('place-filter').addEventListener('click', () => act({type: 'place_filter'}));
  byId('pour').addEventListener('click', () => act({type: 'pour'}));
  byId('reset').addEventListener('click', () => { actions.length = 0; byId('error').hidden = true; render({stage: 'empty', source: {water_ml: 0, sand_g: 0}, filtrate_water_ml: 0, retained_sand_g: 0, initial_water_ml: 0, initial_sand_g: 0, history: []}); });
})();
