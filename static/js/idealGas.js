(() => {
  const form = document.getElementById('gas-form');
  const volume = document.getElementById('volume');
  const temperature = document.getElementById('temperature');
  const error = document.getElementById('error');
  let requestVersion = 0;
  const field = (id) => document.getElementById(id);
  const showVolume = () => { field('volume-readout').textContent = `${Number(volume.value).toFixed(1)} L`; };
  const clear = () => {
    ['volume-result', 'thermometer', 'amount', 'gauge', 'pressure'].forEach((id) => { field(id).textContent = '—'; });
    field('gas-line').setAttribute('points', '');
    field('gas-marker').hidden = true;
    field('chart-summary').textContent = 'Enter supported conditions to see the curve.';
    field('gas-chart').setAttribute('aria-label', 'No supported pressure result');
  };
  const render = (result) => {
    const current = result.current;
    const pressure = Number(current.pressure_atm).toFixed(3);
    field('volume-result').textContent = `${Number(current.volume_l).toFixed(1)} L`;
    field('thermometer').textContent = `${Number(result.temperature_c).toFixed(0)} °C`;
    field('amount').textContent = `${Number(result.amount_mol).toFixed(3)} mol`;
    field('gauge').textContent = `${pressure} atm`;
    field('pressure').textContent = `${pressure} atm`;
    const pistonPosition = 18 + (Number(current.volume_l) - 0.5) / 1.5 * 55;
    field('piston-head').style.left = `${pistonPosition}%`;
    document.querySelector('.piston-gas').style.width = `${pistonPosition}%`;
    document.querySelector('.piston').setAttribute('aria-label', `Piston at ${Number(current.volume_l).toFixed(1)} liters`);
    const top = Number(result.points[0].pressure_atm) * 1.08;
    const x = (v) => 48 + (Number(v) - 0.5) / 1.5 * 416;
    const y = (p) => 176 - Number(p) / top * 160;
    field('gas-line').setAttribute('points', result.points.map((point) => `${x(point.volume_l)},${y(point.pressure_atm)}`).join(' '));
    field('gas-marker').setAttribute('cx', x(current.volume_l));
    field('gas-marker').setAttribute('cy', y(current.pressure_atm));
    field('gas-marker').hidden = false;
    field('chart-max').textContent = `${top.toFixed(2)} atm`;
    field('chart-summary').textContent = `At ${Number(current.volume_l).toFixed(1)} L and ${Number(result.temperature_c).toFixed(0)} °C, calculated pressure is ${pressure} atm.`;
    field('gas-chart').setAttribute('aria-label', `Ideal gas pressure versus volume at ${Number(result.temperature_c).toFixed(0)} degrees Celsius. Current pressure ${pressure} atmospheres at ${Number(current.volume_l).toFixed(1)} liters.`);
  };
  const update = async () => {
    const version = ++requestVersion;
    error.hidden = true;
    if (!form.reportValidity()) { clear(); return; }
    try {
      const response = await fetch(form.dataset.apiUrl, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
        body: JSON.stringify({volume_l: volume.value, temperature_c: temperature.value}),
      });
      const data = await response.json();
      if (version !== requestVersion) return;
      if (!response.ok) throw new Error(data.error || 'Calculation failed.');
      render(data);
    } catch (problem) {
      if (version !== requestVersion) return;
      clear();
      error.textContent = problem.message || 'Calculation failed.';
      error.hidden = false;
    }
  };
  volume.addEventListener('input', showVolume);
  volume.addEventListener('change', update);
  form.addEventListener('submit', (event) => { event.preventDefault(); update(); });
  showVolume();
  update();
})();
