(() => {
  // Readings use the same bounded server models as the lesson. No arbitrary
  // chemical in the free-form canvas is assigned a numeric reading.
  const grid = document.getElementById('measurement-grid');
  const bench = document.getElementById('measurement-workbench');
  if (!grid || !bench) return;
  const photoRoot = grid.dataset.photoRoot;
  const script = document.currentScript;
  const instruments = [
    ['thermometer', 'Digital Thermometer', 'Read a supported H₂O₂ temperature', 'thermometer'],
    ['probe', 'Temperature Probe', 'Track a supported H₂O₂ temperature', 'activity'],
    ['ph', 'pH Meter', 'Read the measured HCl and NaOH beaker', 'droplet'],
    ['stopwatch', 'Stopwatch', 'Time a real interval', 'clock'],
    ['pressure', 'Pressure Sensor', 'Track ideal-gas pressure', 'gauge'],
    ['manometer', 'Digital Manometer', 'Read ideal-gas pressure', 'gauge'],
  ];
  const icons = {
    thermometer: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v8"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    droplet: '<path d="M12 3c-3 4-7 8-7 12a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>',
    gauge: '<path d="M5 18a9 9 0 1 1 14 0H5Z"/><path d="m12 13 4-4"/>',
  };
  let active = null;
  let currentBeaker = null;
  let timerStart = null;
  let timerElapsed = 0;
  let ticker = null;
  let requestNumber = 0;
  const csrf = () => document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || '';
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
  const label = (text, field) => `<label>${text}${field}</label>`;
  const number = (id, min, max, value, step = '1') => `<input id="${id}" type="number" min="${min}" max="${max}" step="${step}" value="${value}" required>`;
  const reading = () => document.getElementById('measurement-reading');
  function setReading(text, error = false) {
    const target = reading();
    if (!target) return;
    target.textContent = text;
    target.classList.toggle('is-error', error);
  }
  function stopTicker() {
    if (ticker) clearInterval(ticker);
    ticker = null;
  }
  function select(id) {
    stopTicker();
    active = id;
    requestNumber++;
    const item = instruments.find(([key]) => key === id);
    grid.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.instrument === id)));
    bench.hidden = false;
    const gas = id === 'pressure' || id === 'manometer';
    let controls = '';
    let note = '';
    let source = '';
    if (id === 'thermometer' || id === 'probe') {
      controls = label('Temperature (°C)', number('instrument-temperature', 40, 50, 40, '0.1')) +
        label('Elapsed lesson time (min)', number('instrument-time', 0, 1200, 0));
      note = 'H₂O₂ lesson: 40–50 °C only. The temperature is a model input, not ambient air.';
      source = 'https://www.chem.wilkes.edu/~mencer/pdf_docs/Chm116_KINETICS_Key.pdf';
    } else if (gas) {
      controls = label('Gas volume (L)', number('instrument-volume', 0.5, 2, 1, '0.1')) +
        label('Gas temperature (°C)', number('instrument-temperature', 0, 50, 25, '0.1'));
      note = 'Ideal-gas lesson: fixed 0.040 mol. This is not a real vessel or gas sample.';
      source = 'https://openstax.org/books/chemistry-2e/pages/9-2-relating-pressure-volume-amount-and-temperature-the-ideal-gas-law';
    } else if (id === 'ph') {
      note = 'Only the measured HCl + NaOH beaker at 25 °C is supported. Prepare and transfer both solutions first.';
      source = 'https://openstax.org/books/chemistry-2e/pages/14-2-ph-and-poh';
    } else {
      note = 'The clock measures elapsed wall time. It does not change the reaction model.';
    }
    bench.innerHTML = `<div class="measurement-workbench-head">${icon(item[3])}<div><h3>${item[1]}</h3><p>${item[2]}</p></div></div>` +
      (controls ? `<form id="instrument-form"><div class="measurement-fields">${controls}</div><button type="submit">${id === 'probe' || id === 'pressure' ? 'Start reading' : 'Take reading'}</button></form>` : '') +
      (id === 'stopwatch' ? '<div class="measurement-timer-controls"><button type="button" id="timer-toggle">Start</button><button type="button" id="timer-reset">Reset</button></div>' : '') +
      (id === 'ph' ? '<button type="button" id="ph-read">Take reading</button>' : '') +
      '<output id="measurement-reading" aria-live="polite">Ready</output>' +
      `<p class="measurement-note">${note} Educational aid only. Follow trained supervision. ${source ? `<a href="${source}" target="_blank" rel="noopener noreferrer">Model source</a>` : ''}</p>`;
    bench.querySelector('form')?.addEventListener('submit', (event) => { event.preventDefault(); takeReading(); });
    bench.querySelector('#ph-read')?.addEventListener('click', readPh);
    bench.querySelector('#timer-toggle')?.addEventListener('click', toggleTimer);
    bench.querySelector('#timer-reset')?.addEventListener('click', resetTimer);
    if (id === 'stopwatch') showTime();
    if (id === 'ph') readPh();
    bench.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
  async function model(url, payload) {
    const response = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRFToken': csrf()}, body: JSON.stringify(payload)});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'This reading is outside the supported model.');
    return data;
  }
  async function takeReading() {
    const form = bench.querySelector('form');
    if (!form?.reportValidity()) return;
    const sequence = ++requestNumber;
    const selected = active;
    const temperature = Number(document.getElementById('instrument-temperature')?.value);
    setReading('Reading…');
    try {
      if (selected === 'thermometer' || selected === 'probe') {
        const time = Number(document.getElementById('instrument-time').value);
        const result = await model(script.dataset.kineticsUrl, {temperature_c: temperature, elapsed_min: time});
        if (sequence !== requestNumber || active !== selected) return;
        setReading(`${Number(result.temperature_c).toFixed(1)} °C · H₂O₂ ${result.current.h2o2_mol_l} mol/L at ${result.elapsed_min} min`);
      } else {
        const volume = Number(document.getElementById('instrument-volume').value);
        const result = await model(script.dataset.gasUrl, {volume_l: volume, temperature_c: temperature});
        if (sequence !== requestNumber || active !== selected) return;
        setReading(`${Number(result.current.pressure_atm).toFixed(3)} atm · ${result.current.volume_l} L · ${result.temperature_c} °C`);
      }
      if (selected === 'probe' || selected === 'pressure') {
        stopTicker();
        ticker = setInterval(takeReading, 1000);
      }
    } catch (error) {
      if (sequence === requestNumber && active === selected) { stopTicker(); setReading(error.message, true); }
    }
  }
  function readPh() {
    const sample = currentBeaker;
    if (!sample || Number(sample.volume_ml) <= 0) return setReading('Transfer a measured HCl or NaOH solution to the beaker first.', true);
    const acid = Number(sample.acid_mmol);
    const base = Number(sample.base_mmol);
    const volume = Number(sample.volume_ml);
    if (![acid, base, volume].every(Number.isFinite) || volume <= 0) return setReading('No valid measured beaker state.', true);
    const excess = (acid - base) / volume; // mmol / mL = mol / L
    const kw = 1e-14; // water ion product at 25 °C
    const root = Math.sqrt(excess * excess + 4 * kw);
    const hydrogen = excess >= 0 ? (excess + root) / 2 : (2 * kw) / (root - excess);
    const ph = -Math.log10(hydrogen);
    setReading(`pH ${ph.toFixed(2)} · ideal strong acid/base at 25 °C · ${volume} mL`);
  }
  function showTime() {
    const elapsed = timerElapsed + (timerStart === null ? 0 : performance.now() - timerStart);
    setReading(`${(elapsed / 1000).toFixed(1)} s elapsed`);
  }
  function toggleTimer() {
    const button = document.getElementById('timer-toggle');
    if (timerStart === null) {
      timerStart = performance.now();
      button.textContent = 'Pause';
      ticker = setInterval(showTime, 100);
    } else {
      timerElapsed += performance.now() - timerStart;
      timerStart = null;
      button.textContent = 'Continue';
      stopTicker();
      showTime();
    }
  }
  function resetTimer() {
    stopTicker();
    timerStart = null;
    timerElapsed = 0;
    document.getElementById('timer-toggle').textContent = 'Start';
    showTime();
  }
  instruments.forEach(([id, name, use, shape]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.instrument = id;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<img class="tool-reference-photo" src="${photoRoot}${id}.jpg" alt="Reference image of ${name}" loading="lazy"><strong>${name}</strong><small>${use}</small>`;
    button.addEventListener('click', () => select(id));
    grid.append(button);
  });
  window.addEventListener('omnilab:measured-beaker', (event) => {
    currentBeaker = event.detail;
    if (active === 'ph') readPh();
  });
  document.getElementById('measurement-dialog').addEventListener('click', (event) => event.stopPropagation());
  document.getElementById('lab-catalog-backdrop').addEventListener('click', stopTicker);
  document.querySelector('#measurement-dialog .lab-catalog-close').addEventListener('click', stopTicker);
  document.querySelectorAll('.excalidraw-floating-toolbar button:not(#trigger-measurement)').forEach((button) => button.addEventListener('click', stopTicker));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') stopTicker(); });
})();
