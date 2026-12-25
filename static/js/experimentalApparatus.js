(() => {
  const grid = document.getElementById('experimental-grid');
  const bench = document.getElementById('experimental-workbench');
  if (!grid || !bench) return;
  const photoRoot = grid.dataset.photoRoot;
  const gasUrl = document.currentScript.dataset.gasUrl;
  const energyUrl = document.currentScript.dataset.energyUrl;
  const sources = {
    titration: 'https://openstax.org/books/chemistry-2e/pages/14-7-acid-base-titrations',
    heat: 'https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry',
    fusion: 'https://openstax.org/books/college-physics/pages/14-3-phase-change-and-latent-heat',
    electrolysis: 'https://openstax.org/books/chemistry-2e/pages/17-7-electrolysis',
    gas: 'https://openstax.org/books/chemistry-2e/pages/9-2-relating-pressure-volume-amount-and-temperature-the-ideal-gas-law',
    filtration: 'https://openbooks.lib.msu.edu/orgchemlabmanual/chapter/filtration-2/',
  };
  const tools = [
    ['burette', 'Burette', 'Deliver NaOH in measured steps', 'titration', '<path d="M10 2h4v14h-4zM8 16h8m-4 0v5m-3-9h6M6 22h12"/>'],
    ['stand', 'Retort Stand', 'Clamp a burette or reflux flask', '', '<path d="M4 22h16M12 22V3m0 5h8m-2-2v4m-2 0h4"/>'],
    ['stirrer', 'Magnetic Stirrer', 'Spin a bar in a water sample', '', '<rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 13V5h10v8M8 10h8m-7 7h6"/>'],
    ['hotplate', 'Hotplate', 'Apply measured energy to water', 'heat', '<rect x="3" y="13" width="18" height="8" rx="2"/><path d="M5 9h14M7 6h10m-7-4h4"/>'],
    ['centrifuge', 'Centrifuge', 'Sediment a sand and water sample', '', '<circle cx="12" cy="13" r="8"/><circle cx="12" cy="13" r="2"/><path d="m12 5 4 4m-12 7 6-2m9 3-5-2"/>'],
    ['vacuum', 'Vacuum Filtration Apparatus', 'Collect water through a sand filter', 'filtration', '<path d="M5 3h14l-5 8v8H9v-8L5 3Zm4 9h5m0 4h6v5H5v-5"/>'],
    ['reflux', 'Reflux Apparatus', 'Return condensate to the flask', '', '<path d="M10 2h4v11m-4-5h4M7 13h10l3 8H4l3-8Zm-2 5h14"/>'],
    ['waterbath', 'Water Bath', 'Set an ideal water bath temperature', 'heat', '<path d="M3 11h18v10H3zM7 8V3m5 5V3m5 5V3m-11 9h12"/>'],
    ['icebath', 'Ice Bath', 'Cool water with a 0 °C bath', 'fusion', '<path d="M3 11h18v10H3zM12 3v7m-3-6 6 5m0-5-6 5m-3 8h12"/>'],
    ['electrophoresis', 'Electrophoresis Chamber', 'Measure band migration in a gel', '', '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M7 8v9m4-9v6m4-6v4m4-4v8"/>'],
    ['chromatography', 'Chromatography Column', 'Collect separated fractions', '', '<path d="M8 2h8v17l-4 3-4-3V2Zm0 6h8m-8 5h8"/>'],
    ['cell', 'Electrolysis Cell', 'Pass charge through a model cell', 'electrolysis', '<path d="M3 8v13h18V8M8 2v13m8-13v13M5 16h14"/>'],
    ['electrodes', 'Electrodes', 'Connect anode and cathode', 'electrolysis', '<path d="M7 3v15m10-15v15M4 21h16M4 8h6m4 0h6"/>'],
    ['sensor', 'Gas Sensor', 'Read ideal gas pressure', 'gas', '<circle cx="12" cy="13" r="8"/><path d="m12 13 4-4M9 3h6m-3 0v2"/>'],
  ];
  const roles = {
    burette: 'dispenser', stand: 'storage', stirrer: 'stirrer', hotplate: 'heater',
    centrifuge: 'separator', vacuum: 'separator', reflux: 'condenser', waterbath: 'heater',
    icebath: 'heater', electrophoresis: 'separator', chromatography: 'separator',
    cell: 'reaction_vessel', electrodes: 'dispenser', sensor: 'measurer',
  };
  window.omnilabExperimentalRoles = Object.freeze(Object.fromEntries(tools.map(([id, name]) => [name, roles[id]])));
  const initialState = () => ({mounted: null, electrodes: false, buretteMl: 0, refluxMl: 20, stirTurns: 0, cellCharge: 0, fractionMl: 0, waterTemp: 25, waterMass: 100, filterSandMass: null});
  let state = initialState();
  let active = null;
  const storageKey = 'experimentalApparatus:v1';
  let results = {};
  try {
    const saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null');
    if (saved && saved.state && typeof saved.state === 'object') {
      for (const key of Object.keys(initialState())) {
        if (Object.hasOwn(saved.state, key) && ['number', 'boolean', 'string'].includes(typeof saved.state[key])) state[key] = saved.state[key];
      }
      if (typeof saved.state.waterSampleActive === 'boolean') state.waterSampleActive = saved.state.waterSampleActive;
      if (saved.results && typeof saved.results === 'object') results = saved.results;
      if (tools.some(([id]) => id === saved.active)) active = saved.active;
    }
  } catch (_) { /* Ignore invalid or unavailable storage. */ }
  const persist = () => {
    try { window.omnilabLabStorage.setItem(storageKey, JSON.stringify({state, results, active})); }
    catch (_) { /* Storage may be unavailable. */ }
  };
  const publishSamples = () => {
    window.dispatchEvent(new CustomEvent('omnilab:supported-water-temperature', {
      detail: state.waterSampleActive ? {temperature_c: state.waterTemp, mass_g: state.waterMass} : null,
    }));
    window.dispatchEvent(new CustomEvent('omnilab:retained-sand', {
      detail: state.filterSandMass !== null ? {mass_g: state.filterSandMass, location: 'filter paper'} : null,
    }));
  };
  const icon = (path) => `<svg viewBox="0 0 24 24" role="img" aria-label="Apparatus illustration" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
  const input = (name, title, min, max, value, step = '1') => `<label>${title}<input name="${name}" type="number" min="${min}" max="${max}" value="${value}" step="${step}" required></label>`;
  const select = (name, title, options) => `<label>${title}<select name="${name}">${options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>`;
  const controls = {
    burette: input('drop', 'Next NaOH delivery (mL)', 0.1, 5, 1, 0.1),
    stand: select('mounted', 'Mount', [['burette', 'Burette'], ['reflux', 'Reflux flask']]),
    stirrer: input('rpm', 'Bar speed (rpm)', 100, 1000, 300) + input('seconds', 'Run time (s)', 1, 60, 10),
    hotplate: input('watts', 'Power to water (W)', 1, 100, 20) + input('seconds', 'Run time (s)', 1, 120, 30),
    centrifuge: input('rpm', 'Rotor speed (rpm)', 500, 3000, 1500) + input('seconds', 'Spin time (s)', 10, 120, 30),
    vacuum: input('water', 'Water in sand sample (mL)', 1, 50, 20) + input('sand', 'Dry sand in sample (g)', 1, 20, 2, 0.1),
    reflux: input('condensate', 'Condensate returned (mL)', 1, 20, 5),
    waterbath: input('bath', 'Water bath setpoint (°C)', 25, 80, 40),
    icebath: input('icemass', 'Ice available in bath (g)', 10, 100, 50),
    electrophoresis: input('front', 'Dye front moved (mm)', 1, 100, 50) + input('band', 'Sample band moved (mm)', 0, 100, 20),
    chromatography: input('fraction', 'Next collected fraction (mL)', 1, 10, 5),
    cell: input('amps', 'Current (A)', 0.01, 1, 0.2, 0.01) + input('seconds', 'Run time (s)', 1, 600, 60),
    electrodes: select('polarity', 'Connection', [['normal', 'Anode + / cathode −'], ['reversed', 'Reverse leads']]),
    sensor: input('volume', 'Gas volume (L)', 0.5, 2, 1, 0.1) + input('temperature', 'Gas temperature (°C)', 0, 50, 25, 0.1),
  };
  const actions = {burette:'Open stopcock', stand:'Lock clamp', stirrer:'Run stirrer', hotplate:'Apply heat', centrifuge:'Spin sample', vacuum:'Start filtration', reflux:'Return condensate', waterbath:'Set bath', icebath:'Cool sample', electrophoresis:'Measure gel band', chromatography:'Collect fraction', cell:'Run electrolysis', electrodes:'Connect electrodes', sensor:'Read sensor'};
  const notes = {
    burette:'25.0 mL of 0.100 M HCl and 0.100 M NaOH. The 50 mL burette tracks delivered volume and ideal pH at 25 °C.',
    stand:'The clamp supports one named apparatus. It does not produce a chemical result.',
    stirrer:'A bar rotates in 100 mL of water. Rotation count is calculated; mixing quality and reactions are not inferred.',
    hotplate:'Ideal 100 g water sample starts at 25 °C. Power × time gives heat; q = mcΔT gives temperature. Range: 0–80 °C, 1–100 W, 1–120 s. No chemical mixture, boiling, or heat loss is modeled.',
    centrifuge:'Teaching sample: 2 g inert sand and 20 mL water. Spinning sediments sand. Separation efficiency is not modeled.',
    vacuum:'Ideal 1–20 g inert sand and measured water. Filter retains sand; collected water uses a no-loss teaching balance.',
    reflux:'Closed 20 mL water demonstration. A chosen condensate volume returns to the flask; vapor rate and temperature are not modeled.',
    waterbath:'The current ideal water sample reaches the selected bath setpoint. Time and losses are not modeled.',
    icebath:'A sealed ideal water sample transfers heat to a separate 0 °C ice bath. Ice melts at 334 J/g. The lesson stops when the ice is used or the sample reaches 0 °C.',
    electrophoresis:'Enter observed migration distances on a reference gel. Relative mobility is a ratio; no DNA size is inferred.',
    chromatography:'A 50 mL reference column holds two pre-marked dye bands. Collect eluate in measured fractions. No retention time or substance identity is inferred.',
    cell:'Ideal charge accounting with an inert-electrode water cell. Faraday law gives electron amount; gas yield is not claimed.',
    electrodes:'Connect or reverse the two leads for the model cell. No voltage or unverified product is claimed.',
    sensor:'Ideal-gas lesson: fixed 0.040 mol in 0.5–2.0 L at 0–50 °C. This is not a real gas sample.',
  };
  const format = (n, places = 2) => Number(n).toFixed(places);
  const values = (form) => Object.fromEntries(new FormData(form).entries());
  const num = (v, key) => Number(v[key]);
  function show(id) {
    active = id;
    persist();
    const item = tools.find(([key]) => key === id);
    grid.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tool === id)));
    if (id === 'burette') {
      bench.hidden = true;
      window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', {detail: {type: 'Burette'}}));
      document.getElementById('measured-glassware').scrollIntoView({block:'nearest', behavior:'smooth'});
      return;
    }
    bench.hidden = false;
    const photo = `<img class="tool-reference-photo" src="${photoRoot}${id}.jpg" alt="Reference image of ${item[1]}">`;
    bench.innerHTML = `<div class="experimental-workbench-head">${photo}<div><h3>${item[1]}</h3><p>${item[2]}</p></div></div><div class="experimental-stage" aria-hidden="true">${photo}</div><form id="experimental-form"><div class="experimental-fields">${controls[id]}</div><button type="submit">${actions[id]}</button></form><output id="experimental-result" role="status" aria-live="polite">Ready</output>${id === 'hotplate' ? '<div id="water-energy-chart" class="water-energy-chart" hidden></div>' : ''}<p class="experimental-note">${notes[id]} Educational aid only. This is not a verified simulation or a replacement for supervision. ${item[3] ? `<a href="${sources[item[3]]}" target="_blank" rel="noopener noreferrer">Model source</a>` : ''}</p><button type="button" class="experimental-reset">Reset lesson</button>`;
    bench.querySelector('form').addEventListener('submit', run);
    bench.querySelector('.experimental-reset').addEventListener('click', () => { state = initialState(); results = {}; persist(); publishSamples(); show(id); });
    if (typeof results[id] === 'string') bench.querySelector('#experimental-result').textContent = results[id];
    bench.scrollIntoView({block:'nearest', behavior:'smooth'});
  }
  async function run(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const v = values(form);
    const out = document.getElementById('experimental-result');
    let result = '';
    try {
      switch (active) {
        case 'burette': {
          if (state.mounted !== 'burette') throw Error('Lock the burette in the Retort Stand first.');
          const delivered = state.buretteMl + num(v, 'drop');
          if (delivered > 50) throw Error('The 50 mL burette is empty. Reset the lesson to refill it.');
          state.buretteMl = delivered;
          const excess = (2.5 - 0.1 * delivered) / (25 + delivered);
          const h = excess >= 0 ? (excess + Math.sqrt(excess * excess + 4e-14)) / 2 : 2e-14 / (Math.sqrt(excess * excess + 4e-14) - excess);
          result = `${format(delivered, 1)} mL NaOH delivered · ${format(50-delivered,1)} mL left · ideal pH ${format(-Math.log10(h),2)}${Math.abs(delivered-25)<1e-8 ? ' · equivalence point' : ''}`;
          break;
        }
        case 'stand': state.mounted = v.mounted; result = `${v.mounted === 'burette' ? 'Burette' : 'Reflux flask'} clamped to the stand. It is supported for the next operation.`; break;
        case 'stirrer': {
          const turns = num(v,'rpm') * num(v,'seconds') / 60;
          state.stirTurns += turns;
          result = `Bar ran ${format(turns,1)} turns in ${v.seconds} s · ${format(state.stirTurns,1)} turns in this sample. No reaction result changed.`; break;
        }
        case 'hotplate': {
          const csrf = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || '';
          const response = await fetch(energyUrl, {method:'POST', headers:{'Content-Type':'application/json','X-CSRFToken':csrf}, body:JSON.stringify({start_c:state.waterTemp,power_w:num(v,'watts'),duration_s:num(v,'seconds')})});
          const data = await response.json();
          if (!response.ok) throw Error(data.error || 'Outside the supported water model.');
          state.waterTemp = data.temperature_c;
          state.waterSampleActive = true;
          result = `${format(data.energy_j,0)} J delivered · ideal water temperature ${format(data.temperature_c,1)} °C.`;
          const chart = document.getElementById('water-energy-chart');
          if (chart) {
            const low = Math.floor(data.start_c);
            const high = Math.ceil(data.temperature_c + 1);
            const height = Math.max(1, high - low);
            const points = data.points.map((point) => `${24 + 292 * point.time_s / data.duration_s},${122 - 92 * (point.temperature_c - low) / height}`).join(' ');
            chart.innerHTML = `<strong>Water temperature during this heating step</strong><svg viewBox="0 0 340 145" role="img" aria-label="Ideal water temperature rises from ${format(data.start_c,1)} to ${format(data.temperature_c,1)} degrees Celsius in ${format(data.duration_s,0)} seconds"><path d="M24 20V122H316" fill="none" stroke="currentColor" opacity=".35"/><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg><span>0 s · ${format(data.start_c,1)} °C</span><span>${format(data.duration_s,0)} s · ${format(data.temperature_c,1)} °C</span>`;
            chart.hidden = false;
          }
          break;
        }
        case 'centrifuge': state.centrifuged = true; result = `Rotor ran at ${v.rpm} rpm for ${v.seconds} s. The 2 g sand sample is at the bottom; 20 mL water remains above it. No separation yield is claimed.`; break;
        case 'vacuum': {
          state.filterWater = num(v,'water');
          state.filterSandMass = num(v,'sand');
          result = `Filter retains ${format(state.filterSandMass,1)} g sand; ${format(state.filterWater,1)} mL water enters the collection flask in this ideal no-loss balance.`; break;
        }
        case 'reflux': {
          if (state.mounted !== 'reflux') throw Error('Lock the reflux flask in the Retort Stand first.');
          const amount = num(v,'condensate');
          if (amount > state.refluxMl) throw Error(`Only ${format(state.refluxMl,1)} mL remains to return.`);
          state.refluxMl -= amount;
          result = `${format(amount,1)} mL condensate returned to the flask · ${format(state.refluxMl,1)} mL remains in this closed demonstration.`; break;
        }
        case 'waterbath': {
          const delta = num(v,'bath') - state.waterTemp;
          state.waterTemp = num(v,'bath');
          state.waterSampleActive = true;
          result = `Water reaches ${v.bath} °C setpoint in the ideal limit · ${format(state.waterMass * 4.186 * delta,0)} J exchanged with ${format(state.waterMass,0)} g water.`; break;
        }
        case 'icebath': {
          const ice = num(v,'icemass');
          const heatNeeded = state.waterMass * 4.186 * state.waterTemp;
          const melted = Math.min(ice, heatNeeded / 334);
          state.waterTemp = Math.max(0, state.waterTemp - melted * 334 / (state.waterMass * 4.186));
          state.waterSampleActive = true;
          result = `Ideal water temperature ${format(state.waterTemp,1)} °C · ${format(melted,1)} g ice melted · ${format(ice-melted,1)} g ice remains. The sample stays sealed.`; break;
        }
        case 'electrophoresis': {
          if (num(v,'band') > num(v,'front')) throw Error('The band cannot travel beyond the dye front in this exercise.');
          result = `Band migration ${v.band} mm / dye front ${v.front} mm = relative mobility ${format(num(v,'band')/num(v,'front'),2)}.`; break;
        }
        case 'chromatography': {
          const collected = state.fractionMl + num(v,'fraction');
          if (collected > 50) throw Error('The 50 mL reference column is empty. Reset the lesson.');
          state.fractionMl = collected;
          result = `${format(num(v,'fraction'),1)} mL fraction collected · ${format(collected,1)} mL total · ${format(50-collected,1)} mL remains. The two reference dye bands stay labeled; no substance identity is assigned.`; break;
        }
        case 'electrodes': state.electrodes = true; result = v.polarity === 'normal' ? 'Anode connected to +; cathode connected to −. The cell can pass current.' : 'Leads reversed. The prior anode is now the cathode. The cell can pass current.'; break;
        case 'cell': {
          if (!state.electrodes) throw Error('Connect the Electrodes before running the cell.');
          const charge = num(v,'amps') * num(v,'seconds');
          state.cellCharge += charge;
          result = `${format(charge,2)} C passed · ${format(charge/96485*1000,3)} mmol electrons · ${format(state.cellCharge,2)} C total.`; break;
        }
        case 'sensor': {
          out.textContent = 'Reading…';
          const csrf = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || '';
          const response = await fetch(gasUrl, {method:'POST', headers:{'Content-Type':'application/json','X-CSRFToken':csrf}, body:JSON.stringify({volume_l:num(v,'volume'),temperature_c:num(v,'temperature')})});
          const data = await response.json();
          if (!response.ok) throw Error(data.error || 'Outside the supported gas model.');
          result = `Gas sensor: ${format(data.current.pressure_atm,3)} atm · ${data.current.volume_l} L · ${data.temperature_c} °C.`;
          break;
        }
      }
      out.classList.remove('is-error');
      out.textContent = result;
      results[active] = result;
      persist();
      publishSamples();
    } catch (error) {
      out.classList.add('is-error');
      out.textContent = error.message;
      const chart = document.getElementById('water-energy-chart');
      if (chart) chart.hidden = true;
    }
  }
  tools.forEach(([id,name,use,,path]) => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.tool = id; button.dataset.role = roles[id]; button.setAttribute('aria-pressed','false');
    button.innerHTML = `<img class="tool-reference-photo" src="${photoRoot}${id}.jpg" alt="Reference image of ${name}" loading="lazy"><strong>${name}</strong><small>${use}</small>`;
    button.addEventListener('click', () => show(id));
    grid.append(button);
  });
  publishSamples();
  if (active) show(active);
})();
