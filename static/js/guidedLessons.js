(() => {
  const dialog = document.getElementById('guided-lessons');
  if (!dialog) return;
  const list = document.getElementById('guided-lessons-list');
  const detail = document.getElementById('guided-lessons-detail');
  const kineticsUrl = document.currentScript.dataset.kineticsUrl;
  const boundary = 'Educational aid only. These results are not verified simulations or a replacement for trained supervision.';
  const lessons = [
    {
      id: 'neutralization', title: 'Measure neutralization', type: 'Reaction',
      goal: 'Compare acid and base amounts with a calculated pH.',
      setup: 'Aqueous HCl and NaOH, each 0.01–1.00 mol/L. Use the measured glassware in the lab.',
      steps: ['Choose a Burette from Glassware.', 'Prepare HCl and NaOH within the shown limits.', 'Transfer measured volumes into the beaker and read the result.', 'Change one volume, then explain why the calculated pH changes.'],
      expected: 'The model compares acid and base moles. The pH changes when one reagent is in excess.',
      equation: 'HCl(aq) + NaOH(aq) → NaCl(aq) + H₂O(l)',
      explanation: 'For these strong electrolytes, the model counts H⁺ and OH⁻ amounts. It calculates the remaining excess after neutralization.',
      failure: 'Other reagents, concentrations, or unsupported volumes have no measured pH result.',
      safety: 'HCl and NaOH can burn skin and eyes. This model does not set safe physical concentrations.',
      source: 'https://openstax.org/books/chemistry-2e/pages/4-5-quantitative-chemical-analysis',
      action: 'Open measured glassware', target: 'neutralization'
    },
    {
      id: 'filtration', title: 'Filter sand and water', type: 'Separation',
      goal: 'Track where water and sand go after ideal filtration.',
      setup: 'Use 1–50 mL water and 1–20 g dry sand in Vacuum Filtration Apparatus.',
      steps: ['Choose Vacuum Filtration Apparatus.', 'Set the water and dry sand amounts within the shown limits.', 'Start filtration and read the filtrate and retained sand.', 'Change one amount and compare the two material balances.'],
      expected: 'The model sends water to the receiver and retains sand on the paper.',
      equation: 'sand + water → retained sand + filtrate water (physical separation)',
      explanation: 'The model assumes complete capture and transfer. It keeps sand mass and water volume as separate quantities.',
      failure: 'The model cannot estimate actual yield, loss, heating, or mixed liquid layers.',
      safety: 'Use only the virtual sample. Real filtration needs trained handling and suitable equipment.',
      source: 'https://openbooks.lib.msu.edu/orgchemlabmanual/chapter/filtration-2/',
      action: 'Open filtration tool', target: 'vacuum'
    },
    {
      id: 'gas', title: 'Compare ideal gas pressure', type: 'Physical chemistry',
      goal: 'See how calculated pressure changes with volume at fixed temperature.',
      setup: 'Hypothetical 0.040 mol ideal gas, 0.5–2.0 L, and 0–50 °C.',
      steps: ['Choose Pressure Sensor from Measurement Instruments.', 'Set 1.0 L and 25 °C, then take a reading.', 'Change volume to 2.0 L while keeping 25 °C.', 'Compare pressure and explain the inverse volume relation.'],
      expected: 'At constant temperature and amount, larger volume gives lower calculated pressure.',
      equation: 'PV = nRT',
      explanation: 'The ideal gas law divides the fixed nRT value by volume. The result applies to this hypothetical sample.',
      failure: 'Real gases, unknown amounts, and values outside the stated range are unsupported.',
      safety: 'Do not use this result to set pressure in a real vessel.',
      source: 'https://openstax.org/books/chemistry-2e/pages/9-2-relating-pressure-volume-amount-and-temperature-the-ideal-gas-law',
      action: 'Open pressure sensor', target: 'pressure'
    },
    {
      id: 'equilibrium', title: 'Explore gas equilibrium', type: 'Reaction',
      goal: 'Compare initial NO₂ with a calculated equilibrium mixture.',
      setup: 'Initial NO₂ from 0.02–0.20 mol/L at 25 °C. The model fixes Kc at 160.',
      steps: ['Open the Gas equilibrium exercise in Experimental Apparatus.', 'Calculate the result for 0.10 mol/L initial NO₂.', 'Change the initial value to 0.20 mol/L and calculate again.', 'Compare both species and explain how the equilibrium relation constrains them.'],
      expected: 'The model gives NO₂ and N₂O₄ concentrations for the chosen starting amount.',
      equation: '2 NO₂(g) ⇌ N₂O₄(g)',
      explanation: 'The model applies Kc to a fixed 25 °C system. It does not calculate time to equilibrium.',
      failure: 'Temperature, pressure, color, and values outside the stated range are unsupported.',
      safety: 'NO₂ is toxic. Do not use this exercise as a physical experiment guide.',
      source: 'https://openstax.org/books/chemistry-2e/pages/13-2-equilibrium-constants',
      action: 'Open equilibrium exercise', target: 'equilibrium'
    },
    {
      id: 'kinetics', title: 'Compare peroxide rates', type: 'Reaction',
      goal: 'See how a bounded rate model changes with temperature and elapsed time.',
      setup: 'Fixed 0.10 mol/L initial H₂O₂, 40–50 °C, and 0–1200 minutes.',
      steps: ['Set 40 °C and 60 minutes, then calculate.', 'Set 50 °C and keep 60 minutes.', 'Compare remaining concentration and rate.', 'Explain how a larger rate constant changes the first-order decay.'],
      expected: 'The model calculates less H₂O₂ remaining at the hotter supported temperature.',
      equation: '2 H₂O₂(aq) → 2 H₂O(l) + O₂(g)',
      explanation: 'The model interpolates two sourced rate constants and applies first-order decay. It does not measure oxygen.',
      failure: 'Catalysts, other starting concentrations, or values outside the ranges are unsupported.',
      safety: 'Peroxide strength changes its hazards. Do not heat or handle peroxide based on this model.',
      source: 'https://www.chem.wilkes.edu/~mencer/pdf_docs/Chm116_KINETICS_Key.pdf',
      action: 'Calculate in this guide', target: 'kinetics'
    }
  ];
  let selected = lessons[0];
  let step = 0;
  let kineticsRequest = 0;
  function render() {
    list.innerHTML = lessons.map(item => `<button type="button" data-lesson="${item.id}" aria-current="${item.id === selected.id ? 'true' : 'false'}"><span>${item.type}</span><strong>${item.title}</strong></button>`).join('');
    const item = selected;
    detail.innerHTML = `<p class="guided-lessons-type">${item.type} · Lesson ${lessons.indexOf(item) + 1} of ${lessons.length}</p>
      <h3>${item.title}</h3><p class="guided-lessons-goal">${item.goal}</p>
      <dl class="guided-lessons-facts"><div><dt>Supported setup</dt><dd>${item.setup}</dd></div><div><dt>Expected observation</dt><dd>${item.expected}</dd></div></dl>
      <div class="guided-lessons-step"><span>STEP ${step + 1} OF ${item.steps.length}</span><p>${item.steps[step]}</p>
      <div class="guided-lessons-controls"><button type="button" id="guided-step-back" ${step === 0 ? 'disabled' : ''}>Back</button><button type="button" id="guided-step-next" ${step === item.steps.length - 1 ? 'disabled' : ''}>Next instruction</button></div></div>
      <div class="guided-lessons-explain"><p><strong>Equation</strong> ${item.equation}</p><p><strong>Why</strong> ${item.explanation}</p><p><strong>Unsupported</strong> ${item.failure}</p><p><strong>Safety</strong> ${item.safety}</p><p>${boundary}</p><a href="${item.source}" target="_blank" rel="noopener noreferrer">Read the model source</a></div>
      ${item.target === 'kinetics' ? '<form id="guided-kinetics-form"><label>Temperature (°C)<input name="temperature" type="number" min="40" max="50" step="1" value="40" required></label><label>Elapsed time (min)<input name="elapsed" type="number" min="0" max="1200" step="1" value="60" required></label><button type="submit">Calculate rate</button><output id="guided-kinetics-result" role="status" aria-live="polite"></output></form>' : `<button type="button" class="guided-lessons-action" id="guided-lesson-open-tool">${item.action}</button>`}`;
  }
  document.getElementById('guided-lessons-open')?.addEventListener('click', () => { step = 0; render(); dialog.showModal(); });
  document.getElementById('guided-lessons-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
  list.addEventListener('click', event => {
    const button = event.target.closest('[data-lesson]');
    if (!button) return;
    selected = lessons.find(item => item.id === button.dataset.lesson);
    step = 0;
    render();
  });
  detail.addEventListener('click', event => {
    if (event.target.id === 'guided-step-back' && step > 0) { step--; render(); }
    if (event.target.id === 'guided-step-next' && step < selected.steps.length - 1) { step++; render(); }
    if (event.target.id !== 'guided-lesson-open-tool') return;
    dialog.close();
    if (selected.target === 'neutralization') {
      window.dispatchEvent(new CustomEvent('omnilab:glassware-selected', {detail: {type: 'Burette'}}));
      return;
    }
    const catalog = selected.target === 'pressure' ? 'measurement' : 'experimental';
    document.getElementById(`trigger-${catalog}`).click();
    if (selected.target === 'equilibrium') {
      const exercise = document.querySelector('.experimental-existing-lesson');
      exercise.open = true;
      exercise.scrollIntoView({block: 'nearest'});
    } else {
      document.querySelector(`[data-${catalog === 'measurement' ? 'instrument' : 'tool'}="${selected.target}"]`)?.click();
    }
  });
  detail.addEventListener('submit', async event => {
    if (event.target.id !== 'guided-kinetics-form') return;
    event.preventDefault();
    const output = document.getElementById('guided-kinetics-result');
    const data = new FormData(event.target);
    const request = ++kineticsRequest;
    output.textContent = 'Calculating…';
    try {
      const response = await fetch(kineticsUrl, {
        method: 'POST', headers: {'Content-Type': 'application/json', 'X-CSRFToken': document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || ''},
        body: JSON.stringify({temperature_c: data.get('temperature'), elapsed_min: data.get('elapsed')})
      });
      const result = await response.json();
      if (request !== kineticsRequest || !output.isConnected) return;
      output.textContent = response.ok ? `At ${result.temperature_c} °C and ${result.elapsed_min} min: ${result.current.h2o2_mol_l.toFixed(4)} mol/L remains; calculated rate ${result.current.rate_mol_l_min.toExponential(3)} mol/L/min.` : result.error || 'This setup is unsupported.';
    } catch (_) { if (request === kineticsRequest && output.isConnected) output.textContent = 'The model could not load. Try again.'; }
  });
  detail.addEventListener('input', event => {
    if (!event.target.closest('#guided-kinetics-form')) return;
    kineticsRequest++;
    const form = event.target.form;
    document.getElementById('guided-kinetics-result').textContent = form.checkValidity() ? 'Calculate to update this result.' : 'Outside the supported range. Enter values shown above.';
  });
})();
