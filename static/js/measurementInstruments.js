(() => {
  // Readings use bounded lesson state. No arbitrary chemical in the free-form
  // canvas is assigned a numeric reading.
  const grid = document.getElementById('measurement-grid');
  const bench = document.getElementById('measurement-workbench');
  if (!grid || !bench) return;
  const photoRoot = grid.dataset.photoRoot;
  const script = document.currentScript;
  // balance.jpg: Stan Zurek, "Waga elektroniczna", CC BY-SA 3.0.
  // https://commons.wikimedia.org/wiki/File:Waga_elektroniczna.jpg
  // https://creativecommons.org/licenses/by-sa/3.0/ (resized to 500px).
  const instruments = [
    ['thermometer', 'Digital Thermometer', 'Read the current modeled water sample', 'thermometer'],
    ['probe', 'Temperature Probe', 'Track the current modeled water sample', 'activity'],
    ['balance', 'Digital Balance', 'Weigh retained sand from filtration', 'balance'],
    ['ph', 'pH Meter', 'Read the measured HCl and NaOH beaker', 'droplet'],
    ['stopwatch', 'Stopwatch', 'Time a real interval', 'clock'],
    ['pressure', 'Pressure Sensor', 'Track ideal-gas pressure', 'gauge'],
    ['manometer', 'Digital Manometer', 'Read ideal-gas pressure', 'gauge'],
  ];
  const roles = Object.fromEntries(instruments.map(([, name]) => [name, 'measurer']));
  window.omnilabMeasurementRoles = Object.freeze(roles);
  const icons = {
    thermometer: '<path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z"/><path d="M12 9v8"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    droplet: '<path d="M12 3c-3 4-7 8-7 12a7 7 0 0 0 14 0c0-4-4-8-7-12Z"/>',
    clock: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>',
    gauge: '<path d="M5 18a9 9 0 1 1 14 0H5Z"/><path d="m12 13 4-4"/>',
    balance: '<path d="M4 20h16M6 16h12l1 4H5l1-4ZM8 16V7h8v9M9 4h6v3H9z"/>',
  };
  const storageKey = 'measurementInstruments:v1';
  let saved = null;
  try { saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null'); } catch (_) {}
  let active = null;
  let currentBeaker = null;
  let waterSample = null;
  let retainedSand = null;
  let timerStart = null;
  let timerElapsed = Number.isFinite(saved?.timerElapsed) && saved.timerElapsed >= 0 ? saved.timerElapsed : 0;
  let ticker = null;
  let requestNumber = 0;
  function persist() {
    const elapsed = timerElapsed + (timerStart === null ? 0 : performance.now() - timerStart);
    const gasForm = bench.querySelector('#instrument-form');
    const gas = gasForm ? {
      volume: gasForm.querySelector('#instrument-volume')?.value,
      temperature: gasForm.querySelector('#instrument-temperature')?.value,
    } : saved?.gas;
    saved = {active, timerElapsed: elapsed, gas};
    try { window.omnilabLabStorage.setItem(storageKey, JSON.stringify(saved)); } catch (_) {}
  }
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
  function select(id, scroll = true) {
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
      note = 'Reads the ideal 100 g water sample after Hotplate, Water Bath, or Ice Bath acts. Range: 0–80 °C. Other mixtures have no modeled temperature.';
      source = 'https://openstax.org/books/college-physics/pages/14-2-temperature-change-and-heat-capacity';
    } else if (id === 'balance') {
      note = 'Weighs 1–20 g dry sand retained by the Vacuum Filtration Apparatus. The model assumes complete capture; it does not measure real yield.';
      source = 'https://openbooks.lib.msu.edu/orgchemlabmanual/chapter/filtration-2/';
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
      (controls ? `<form id="instrument-form"><div class="measurement-fields">${controls}</div><button type="submit">${id === 'pressure' ? 'Start reading' : 'Take reading'}</button></form>` : '') +
      (id === 'stopwatch' ? '<div class="measurement-timer-controls"><button type="button" id="timer-toggle">Start</button><button type="button" id="timer-reset">Reset</button></div>' : '') +
      (id === 'ph' || id === 'thermometer' || id === 'probe' || id === 'balance' ? '<button type="button" id="sample-read">Take reading</button>' : '') +
      '<output id="measurement-reading" aria-live="polite">Ready</output>' +
      `<p class="measurement-note">${note} Educational aid only. Follow trained supervision. ${source ? `<a href="${source}" target="_blank" rel="noopener noreferrer">Model source</a>` : ''}</p>`;
    bench.querySelector('form')?.addEventListener('submit', (event) => { event.preventDefault(); takeReading(); });
    if (gas && saved?.gas) {
      const volume = bench.querySelector('#instrument-volume');
      const temperature = bench.querySelector('#instrument-temperature');
      if (volume && saved.gas.volume !== undefined) volume.value = saved.gas.volume;
      if (temperature && saved.gas.temperature !== undefined) temperature.value = saved.gas.temperature;
    }
    bench.querySelector('form')?.addEventListener('input', persist);
    bench.querySelector('#sample-read')?.addEventListener('click', readSample);
    bench.querySelector('#timer-toggle')?.addEventListener('click', toggleTimer);
    bench.querySelector('#timer-reset')?.addEventListener('click', resetTimer);
    if (id === 'stopwatch') showTime();
    if (['ph', 'thermometer', 'probe', 'balance'].includes(id)) readSample();
    persist();
    if (scroll) bench.scrollIntoView({block: 'nearest', behavior: 'smooth'});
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
      const volume = Number(document.getElementById('instrument-volume').value);
      const result = await model(script.dataset.gasUrl, {volume_l: volume, temperature_c: temperature});
      if (sequence !== requestNumber || active !== selected) return;
      setReading(`${Number(result.current.pressure_atm).toFixed(3)} atm · ${result.current.volume_l} L · ${result.temperature_c} °C`);
      if (selected === 'pressure') {
        stopTicker();
        ticker = setInterval(takeReading, 1000);
      }
    } catch (error) {
      if (sequence === requestNumber && active === selected) { stopTicker(); setReading(error.message, true); }
    }
  }
  function readSample() {
    if (active === 'ph') return readPh();
    if (active === 'thermometer' || active === 'probe') {
      const value = Number(waterSample?.temperature_c);
      if (!waterSample || !Number.isFinite(value) || value < 0 || value > 80) {
        return setReading('No supported water sample. Use Hotplate, Water Bath, or Ice Bath first.', true);
      }
      return setReading(`${value.toFixed(1)} °C · ideal 100 g water sample`);
    }
    if (active === 'balance') {
      const value = Number(retainedSand?.mass_g);
      if (!retainedSand || !Number.isFinite(value) || value <= 0 || value > 20) {
        return setReading('No supported solid sample. Run Vacuum Filtration first.', true);
      }
      return setReading(`${value.toFixed(1)} g · dry sand retained on filter paper`);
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
    persist();
  }
  function resetTimer() {
    stopTicker();
    timerStart = null;
    timerElapsed = 0;
    document.getElementById('timer-toggle').textContent = 'Start';
    showTime();
    persist();
  }
  instruments.forEach(([id, name, use, shape]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.instrument = id;
    button.dataset.role = 'measurer';
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `<img class="tool-reference-photo" src="${photoRoot}${id}.jpg" alt="Reference image of ${name}" loading="lazy"><strong>${name}</strong><small>${use}</small>`;
    button.addEventListener('click', () => select(id));
    grid.append(button);
  });
  window.addEventListener('omnilab:before-save', persist);
  if (instruments.some(([id]) => id === saved?.active)) select(saved.active, false);
  window.addEventListener('omnilab:measured-beaker', (event) => {
    currentBeaker = event.detail;
    if (active === 'ph') readPh();
  });
  window.addEventListener('omnilab:supported-water-temperature', (event) => {
    waterSample = event.detail;
    if (active === 'thermometer' || active === 'probe') readSample();
  });
  window.addEventListener('omnilab:retained-sand', (event) => {
    retainedSand = event.detail;
    if (active === 'balance') readSample();
  });
  document.getElementById('measurement-dialog').addEventListener('click', (event) => event.stopPropagation());
  document.getElementById('lab-catalog-backdrop').addEventListener('click', stopTicker);
  document.querySelector('#measurement-dialog .lab-catalog-close').addEventListener('click', stopTicker);
  document.querySelectorAll('.excalidraw-floating-toolbar button:not(#trigger-measurement)').forEach((button) => button.addEventListener('click', stopTicker));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') stopTicker(); });
})();
