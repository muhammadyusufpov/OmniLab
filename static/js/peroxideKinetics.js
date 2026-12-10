(() => {
  const form = document.getElementById('kinetics-form');
  const temperature = document.getElementById('temperature');
  const elapsed = document.getElementById('elapsed');
  const error = document.getElementById('error');
  const readout = document.getElementById('timer-readout');
  const setText = (id, value) => { document.getElementById(id).textContent = value; };
  let requestId = 0;

  async function update() {
    const currentRequest = ++requestId;
    readout.textContent = `${elapsed.value} min`;
    const response = await fetch(form.dataset.apiUrl, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
      body: JSON.stringify({temperature_c: temperature.value, elapsed_min: elapsed.value})
    });
    const data = await response.json();
    if (currentRequest !== requestId) return;
    if (!response.ok) { error.textContent = data.error || 'This setup is unsupported.'; error.hidden = false; return; }
    error.hidden = true;
    setText('thermometer', `${data.temperature_c.toFixed(1)} °C`);
    setText('clock', `${data.elapsed_min} min`);
    setText('rate-constant', `${data.rate_constant_per_min.toExponential(3)} min⁻¹`);
    setText('current-rate', `${data.current.rate_mol_l_min.toExponential(3)} mol/L/min`);
    setText('remaining', `${data.current.h2o2_mol_l.toFixed(4)} mol/L`);
    setText('half-life', `Calculated half-life: ${data.half_life_min} min`);
    setText('chart-summary', `At ${data.elapsed_min} min and ${data.temperature_c.toFixed(1)} °C, ${data.current.h2o2_mol_l.toFixed(4)} mol/L remains.`);
    const coordinates = data.points.map(point => `${50 + point.time_min / 1200 * 450},${195 - point.h2o2_mol_l / 0.1 * 175}`);
    document.getElementById('curve').setAttribute('points', coordinates.join(' '));
    const marker = document.getElementById('marker');
    marker.setAttribute('cx', 50 + data.elapsed_min / 1200 * 450);
    marker.setAttribute('cy', 195 - data.current.h2o2_mol_l / 0.1 * 175);
  }

  async function safeUpdate(event) {
    if (event) event.preventDefault();
    try { await update(); }
    catch { error.textContent = 'The model could not load. Try again.'; error.hidden = false; }
  }
  form.addEventListener('submit', safeUpdate);
  temperature.addEventListener('change', safeUpdate);
  elapsed.addEventListener('input', safeUpdate);
  safeUpdate();
})();
