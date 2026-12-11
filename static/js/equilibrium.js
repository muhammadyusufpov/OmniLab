(() => {
  const form = document.getElementById('equilibrium-form');
  if (!form) return;
  const input = document.getElementById('equilibrium-initial');
  const error = document.getElementById('equilibrium-error');
  const gauge = document.getElementById('equilibrium-gauge');
  const n2o4 = document.getElementById('equilibrium-n2o4');
  const line = document.getElementById('equilibrium-line');
  const marker = document.getElementById('equilibrium-marker');
  const chart = document.getElementById('equilibrium-chart');
  const summary = document.getElementById('equilibrium-summary');
  let version = 0;

  const clear = () => {
    gauge.textContent = '—';
    n2o4.textContent = '—';
    line.setAttribute('points', '');
    marker.setAttribute('hidden', '');
    summary.textContent = 'Enter a supported concentration to see the curve.';
    chart.setAttribute('aria-label', 'No equilibrium result');
  };
  const render = (data) => {
    const no2 = Number(data.current.no2_m);
    const partner = Number(data.current.n2o4_m);
    gauge.textContent = `${no2.toFixed(4)} mol/L`;
    n2o4.textContent = `${partner.toFixed(4)} mol/L`;
    const ymax = Math.max(...data.points.map((point) => Number(point.no2_m))) * 1.1;
    const x = (initial) => 32 + (Number(initial) - 0.02) / 0.18 * 314;
    const y = (value) => 134 - Number(value) / ymax * 120;
    line.setAttribute('points', data.points.map((point) => `${x(point.initial_no2_m)},${y(point.no2_m)}`).join(' '));
    marker.setAttribute('cx', x(data.initial_no2_m));
    marker.setAttribute('cy', y(no2));
    marker.removeAttribute('hidden');
    summary.textContent = `Starting at ${Number(data.initial_no2_m).toFixed(2)} mol/L NO₂ gives ${no2.toFixed(4)} mol/L NO₂ at equilibrium.`;
    chart.setAttribute('aria-label', `Equilibrium NO₂ concentration versus starting NO₂ concentration at 25 degrees Celsius. Current value: ${no2.toFixed(4)} moles per liter.`);
  };
  const update = async () => {
    const current = ++version;
    error.hidden = true;
    if (!form.reportValidity()) { clear(); return; }
    try {
      const response = await fetch(form.dataset.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
        body: JSON.stringify({initial_no2_m: input.value}),
      });
      const data = await response.json();
      if (current !== version) return;
      if (!response.ok) throw new Error(data.error || 'Calculation failed.');
      render(data);
    } catch (problem) {
      if (current !== version) return;
      clear();
      error.textContent = problem.message || 'Calculation failed.';
      error.hidden = false;
    }
  };
  input.addEventListener('input', () => { ++version; clear(); error.hidden = true; });
  form.addEventListener('submit', (event) => { event.preventDefault(); update(); });
  update();
})();
