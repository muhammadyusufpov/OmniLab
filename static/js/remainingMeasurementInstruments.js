(() => {
  // These are bounded teaching samples. They do not measure arbitrary canvas chemicals.
  const grid = document.getElementById('measurement-grid');
  const bench = document.getElementById('measurement-workbench');
  if (!grid || !bench) return;
  const sources = {
    mass: 'https://www.nist.gov/programs-projects/calibration-mass-standards',
    conductivity: 'https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication260-142.pdf',
    optics: 'https://www.nist.gov/programs-projects/traceability-molecular-spectrophotometry',
    color: 'https://www.nist.gov/programs-projects/traceability-molecular-spectrophotometry',
    density: 'https://nvlpubs.nist.gov/nistpubs/jres/048/1/V48.N01.A01.pdf',
    refraction: 'https://www.nist.gov/system/files/documents/srd/jpcrd389.pdf',
    heat: 'https://openstax.org/books/chemistry-2e/pages/5-2-calorimetry',
  };
  const instruments = [
    ['analytical', 'Analytical Balance', 'Tare, shield, then weigh a reference mass', 'mass'],
    ['digital', 'Digital Balance', 'Tare, then weigh a reference mass', 'mass'],
    ['conductivity', 'Conductivity Meter', 'Calibrate and immerse in KCl standard', 'conductivity'],
    ['spectro', 'Spectrophotometer', 'Blank and read an ideal optical filter', 'optics'],
    ['colorimeter', 'Colorimeter', 'Blank and read an ideal color filter', 'color'],
    ['hydrometer', 'Hydrometer', 'Float in reference water', 'density'],
    ['refractometer', 'Refractometer', 'Zero and read reference water', 'refraction'],
    ['calorimeter', 'Calorimeter', 'Mix two measured water portions', 'heat'],
  ];
  const glyphs = {
    mass: '<path d="M4 19h16M7 16h10l-2-8H9l-2 8ZM12 8V4m-3 0h6"/>',
    conductivity: '<path d="M7 3v8m10-8v8M5 11h14v9H5zM8 16h8"/>',
    optics: '<path d="M3 12h6m6 0h6M9 5v14l6-4V9L9 5Z"/>',
    color: '<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/>',
    density: '<path d="M12 3v11m-3 0h6m-3 0v6M5 17c2 2 4 2 7 0 3 2 5 2 7 0"/>',
    refraction: '<path d="M3 8h7l5 8h6M10 8l5-5M15 16l-2 5"/>',
    heat: '<path d="M6 7h12l-2 13H8L6 7ZM9 3v3m4-3v3m4-3v3"/>',
  };
  const icon = (key) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[key]}</svg>`;
  const selectField = (id, title, options) => `<label>${title}<select id="${id}">${options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></label>`;
  const input = (id, title, min, max, value) => `<label>${title}<input id="${id}" type="number" min="${min}" max="${max}" step="1" value="${value}" required></label>`;
  const unknown = ['unknown', 'Unknown sample'];
  let selected = null;
  let calibrated = false;
  let blanked = false;
  let tared = false;
  let shielded = false;
  const read = (message, error = false) => {
    const output = document.getElementById('measurement-reading');
    if (!output) return;
    output.textContent = message;
    output.classList.toggle('is-error', error);
  };
  const value = (id) => document.getElementById(id)?.value;
  const supported = (id, expected) => value(id) === expected;
  function mount(id) {
    // The six original instruments may have a running timer or sensor.
    window.dispatchEvent(new Event('omnilab:measurement-switch'));
    selected = id;
    calibrated = false;
    blanked = false;
    tared = false;
    shielded = false;
    const item = instruments.find(([key]) => key === id);
    grid.querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.instrument === id)));
    let fields = '';
    let actions = '';
    let note = '';
    if (id === 'analytical' || id === 'digital') {
      fields = selectField('reference-mass', 'Place on pan', [unknown, ['empty', 'Empty pan'], ['1', '1 g nominal reference mass'], ['10', '10 g nominal reference mass'], ['100', '100 g nominal reference mass']]);
      actions = '<button type="button" data-action="tare">Tare empty pan</button>' +
        (id === 'analytical' ? '<button type="button" data-action="shield">Close draft shield</button>' : '') +
        '<button type="button" data-action="weigh">Weigh</button>';
      note = 'Nominal reference masses only. This is an ideal exercise, not a certified mass or a real balance calibration.';
    } else if (id === 'conductivity') {
      fields = selectField('conductivity-sample', 'Sample at 25 °C', [unknown, ['kcl', '0.01 mol/kg KCl standard']]);
      actions = '<button type="button" data-action="calibrate">Calibrate with KCl</button><button type="button" data-action="immerse">Immerse probe</button>';
      note = 'NIST reports 1408.23 µS/cm for this KCl primary standard at 25 °C. No other solution is modeled.';
    } else if (id === 'spectro' || id === 'colorimeter') {
      fields = selectField('optical-sample', 'Optical sample', [unknown, ['blank', 'Air blank'], ['filter', id === 'spectro' ? 'Ideal 50% neutral filter' : 'Ideal 25% color filter']]);
      actions = '<button type="button" data-action="blank">Set air blank</button><button type="button" data-action="scan">' + (id === 'spectro' ? 'Scan at 546 nm' : 'Read at 550 nm') + '</button>';
      note = 'The filter is an ideal teaching standard, not a certified physical specimen. Absorbance is −log₁₀(transmittance).';
    } else if (id === 'hydrometer') {
      fields = selectField('water-sample', 'Liquid at 20 °C', [unknown, ['water', 'Reference pure water']]);
      actions = '<button type="button" data-action="float">Float hydrometer</button>';
      note = 'Reference water density is 0.9982 g/mL at 20 °C. Dissolved chemicals are unsupported.';
    } else if (id === 'refractometer') {
      fields = selectField('water-sample', 'Sample at 20 °C', [unknown, ['water', 'Reference pure water']]);
      actions = '<button type="button" data-action="zero">Zero with water</button><button type="button" data-action="prism">Place water on prism</button>';
      note = 'Reference water near 589 nm has refractive index about 1.333. Other samples are unsupported.';
    } else {
      fields = selectField('heat-sample', 'Contents', [unknown, ['water', 'Pure water, insulated ideal cup']]) +
        input('cool-mass', 'Cool water (g)', 10, 200, 50) + input('cool-temp', 'Cool water (°C)', 0, 40, 20) +
        input('warm-mass', 'Warm water (g)', 10, 200, 50) + input('warm-temp', 'Warm water (°C)', 20, 80, 40);
      actions = '<button type="button" data-action="mix">Mix and close lid</button>';
      note = 'Ideal insulated water mixing uses 4.184 J/(g·°C). Heat loss and chemical reactions are excluded.';
    }
    bench.hidden = false;
    bench.innerHTML = `<div class="measurement-workbench-head">${icon(item[3])}<div><h3>${item[1]}</h3><p>${item[2]}</p></div></div>` +
      `<div class="measurement-fields">${fields}</div><div class="measurement-timer-controls measurement-steps">${actions}</div>` +
      '<output id="measurement-reading" aria-live="polite">Choose a supported sample and follow the instrument steps.</output>' +
      `<p class="measurement-note">${note} Educational aid only. Follow trained supervision. <a href="${sources[item[3]]}" target="_blank" rel="noopener noreferrer">Source</a></p>`;
    bench.querySelectorAll('[data-action]').forEach((button) => button.addEventListener('click', () => act(button.dataset.action)));
    bench.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
  function act(action) {
    if (selected === 'analytical' || selected === 'digital') {
      if (action === 'tare') {
        if (!supported('reference-mass', 'empty')) return read('Remove the mass before taring.', true);
        tared = true; return read('Empty pan tared. Place a nominal reference mass.');
      }
      if (action === 'shield') { shielded = true; return read('Draft shield closed.'); }
      if (!tared || (selected === 'analytical' && !shielded)) return read('Tare the empty pan' + (selected === 'analytical' ? ' and close the shield' : '') + ' first.', true);
      if (!['1', '10', '100'].includes(value('reference-mass'))) return read('This mass has no supported reading.', true);
      return read(`${value('reference-mass')} g nominal reference mass`);
    }
    if (selected === 'conductivity') {
      if (!supported('conductivity-sample', 'kcl')) return read('Only the KCl standard at 25 °C is supported.', true);
      if (action === 'calibrate') { calibrated = true; return read('KCl standard selected. Meter calibrated for the teaching exercise.'); }
      return calibrated ? read('1408.23 µS/cm · 0.01 mol/kg KCl · 25 °C') : read('Calibrate with KCl before immersing the probe.', true);
    }
    if (selected === 'spectro' || selected === 'colorimeter') {
      if (action === 'blank') {
        if (!supported('optical-sample', 'blank')) return read('Select the air blank first.', true);
        blanked = true; return read('Air blank set to 100% transmittance.');
      }
      if (!blanked) return read('Set the air blank before reading the filter.', true);
      if (!supported('optical-sample', 'filter')) return read('Only the ideal filter has a supported reading.', true);
      const transmittance = selected === 'spectro' ? 0.5 : 0.25;
      return read(`${(-Math.log10(transmittance)).toFixed(3)} A · ${(transmittance * 100).toFixed(0)}% transmittance · ideal ${selected === 'spectro' ? '546' : '550'} nm filter`);
    }
    if (selected === 'hydrometer') return supported('water-sample', 'water') ? read('0.9982 g/mL · pure water · 20 °C') : read('No density model for this liquid.', true);
    if (selected === 'refractometer') {
      if (!supported('water-sample', 'water')) return read('Only pure water at 20 °C is supported.', true);
      if (action === 'zero') { calibrated = true; return read('Water reference set at 589 nm.'); }
      return calibrated ? read('n ≈ 1.333 · pure water · 20 °C · 589 nm') : read('Zero with reference water first.', true);
    }
    if (!supported('heat-sample', 'water')) return read('Only pure water mixing is supported.', true);
    const ids = ['cool-mass', 'cool-temp', 'warm-mass', 'warm-temp'];
    if (!ids.every((id) => document.getElementById(id).checkValidity())) return read('Enter values inside the stated ranges.', true);
    const [coolMass, coolTemp, warmMass, warmTemp] = ids.map((id) => Number(value(id)));
    if (warmTemp <= coolTemp) return read('Warm water must start above cool water.', true);
    const finalTemp = (coolMass * coolTemp + warmMass * warmTemp) / (coolMass + warmMass);
    const heat = coolMass * 4.184 * (finalTemp - coolTemp);
    return read(`${finalTemp.toFixed(1)} °C ideal final · ${heat.toFixed(1)} J transferred to cool water`);
  }
  instruments.forEach(([id, name, description, glyph]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.instrument = id;
    button.setAttribute('aria-pressed', 'false');
    button.innerHTML = `${icon(glyph)}<strong>${name}</strong><small>${description}</small>`;
    button.addEventListener('click', () => mount(id));
    grid.append(button);
  });
})();
