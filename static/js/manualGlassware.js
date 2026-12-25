(() => {
  const panel = document.getElementById('manual-tool');
  const lessons = {
    'Mortar and Pestle': {
      title: 'Grind a solid sample',
      start: 'Place 0.6 g of dry sodium chloride crystals in the mortar.',
      actions: [
        ['Place NaCl crystals', '0.6 g of sodium chloride crystals is in the mortar.'],
        ['Grind sample', 'The sodium chloride crystals are now fine powder.'],
        ['Collect powder', '0.6 g of ground sodium chloride is ready for the volumetric flask.'],
      ],
      limit: 'Grinding changes particle size only. The 0.6 g sample is a fixed classroom amount; no reaction or particle size calculation is modeled.',
    },
    'Petri Dish': {
      title: 'Inspect a small sample',
      start: 'Place a labelled, inert practice sample in the dish.',
      actions: [
        ['Place sample', 'The practice sample is in the open dish.'],
        ['Cover dish', 'The lid covers the sample.'],
        ['Open and inspect', 'The dish is open for a visual inspection.'],
        ['Remove sample', 'The practice sample has been removed.'],
      ],
      limit: 'No growth, contamination, or chemical change is modeled.',
    },
    'Desiccator': {
      title: 'Store a dry sample',
      start: 'Open the lid before placing an already dry practice sample.',
      actions: [
        ['Open lid', 'The lid is open.'],
        ['Place dry sample', 'The dry practice sample is in the chamber.'],
        ['Close lid', 'The lid is closed around the dry sample.'],
        ['Open lid', 'The chamber is open.'],
        ['Remove sample', 'The sample has been removed.'],
      ],
      limit: 'This exercise models enclosure only. It does not calculate moisture removal or drying time.',
    },
  };
  let selected = null;
  let step = 0;
  let grindStrokes = 0;
  const storageKey = 'manualGlassware:v1';
  const groundSampleKey = 'groundNaClSample:v1';
  try {
    const saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null');
    if (saved && Object.hasOwn(lessons, saved.selected) && Number.isInteger(saved.step)
        && saved.step >= 0 && saved.step <= lessons[saved.selected].actions.length) {
      selected = saved.selected;
      step = saved.step;
      grindStrokes = Math.min(5, Math.max(0, Number(saved.grindStrokes) || 0));
      panel.hidden = false;
      render();
    }
  } catch (_) { /* Ignore invalid or unavailable storage. */ }

  function persist() {
    try {
      if (selected) window.omnilabLabStorage.setItem(storageKey, JSON.stringify({selected, step, grindStrokes}));
      else window.omnilabLabStorage.removeItem(storageKey);
    } catch (_) { /* Storage may be unavailable. */ }
  }

  function render() {
    if (!selected) return;
    const lesson = lessons[selected];
    window.omnilabLidOpen ||= {};
    if (selected === 'Desiccator') window.omnilabLidOpen.Desiccator = [1, 2, 4].includes(step);
    const mixture = document.getElementById('current-mixture');
    const hasSample = selected === 'Desiccator' ? step >= 2 && step < 5 : step > 0 && step < lesson.actions.length;
    if (mixture) mixture.textContent = `${selected} · ${hasSample ? selected === 'Mortar and Pestle' ? '0.6 g NaCl' : 'practice sample' : 'empty'}`;
    panel.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = lesson.title;
    const stage = document.createElement('div');
    stage.className = `manual-tool-stage manual-tool-stage--${selected.toLowerCase().replaceAll(' ', '-')} step-${step}`;
    stage.setAttribute('role', 'img');
    stage.setAttribute('aria-label', step === 0 ? lesson.start : lesson.actions[step - 1][1]);
    const sample = document.createElement('span');
    sample.className = 'manual-tool-sample';
    stage.append(sample);
    if (selected === 'Mortar and Pestle' && step === 1) {
      const pestle = document.createElement('span');
      pestle.className = 'manual-tool-pestle';
      stage.append(pestle);
      let lastX = null;
      stage.addEventListener('pointerdown', (event) => {
        lastX = event.clientX;
        stage.setPointerCapture(event.pointerId);
      });
      stage.addEventListener('pointermove', (event) => {
        if (lastX === null) return;
        pestle.style.left = `${Math.max(25, Math.min(120, event.offsetX))}px`;
        if (Math.abs(event.clientX - lastX) < 16) return;
        lastX = event.clientX;
        grindStrokes = Math.min(5, grindStrokes + 1);
        if (grindStrokes === 5) { step = 2; persist(); render(); }
        else { persist(); status.textContent = `Use the pestle across the sample · ${grindStrokes}/5 strokes.`; }
      });
      stage.addEventListener('pointerup', () => { lastX = null; });
      stage.addEventListener('pointercancel', () => { lastX = null; });
    }
    const status = document.createElement('p');
    status.id = 'manual-tool-status';
    status.setAttribute('role', 'status');
    status.textContent = selected === 'Mortar and Pestle' && step === 1
      ? `Use the pestle across the sample · ${grindStrokes}/5 strokes.`
      : step === 0 ? lesson.start : lesson.actions[step - 1][1];
    const controls = document.createElement('div');
    controls.className = 'manual-tool-actions';
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = selected === 'Mortar and Pestle' && step === 1
      ? `Press pestle · ${grindStrokes}/5`
      : step < lesson.actions.length ? lesson.actions[step][0] : 'Start again';
    next.addEventListener('click', () => {
      if (selected === 'Mortar and Pestle' && step === 1) {
        grindStrokes = Math.min(5, grindStrokes + 1);
        if (grindStrokes === 5) step = 2;
      } else step = step < lesson.actions.length ? step + 1 : 0;
      if (selected === 'Mortar and Pestle' && step === 3) {
        try { window.omnilabLabStorage.setItem(groundSampleKey, JSON.stringify({chemical: 'NaCl', mass_g: 0.6, form: 'powder'})); }
        catch (_) { /* Grinding still works if storage is unavailable. */ }
        window.dispatchEvent(new Event('omnilab:ground-sample-ready'));
      }
      if (step === 0) grindStrokes = 0;
      persist();
      render();
    });
    controls.append(next);
    const boundary = document.createElement('p');
    boundary.className = 'manual-tool-boundary';
    boundary.textContent = lesson.limit;
    panel.append(heading, stage, status, controls, boundary);
  }

  window.addEventListener('omnilab:glassware-selected', (event) => {
    selected = Object.hasOwn(lessons, event.detail.type) ? event.detail.type : null;
    step = 0;
    grindStrokes = 0;
    panel.hidden = !selected;
    persist();
    if (selected) render();
  });
  window.addEventListener('omnilab:lid-set', (event) => {
    if (selected !== 'Desiccator' || event.detail.type !== 'Desiccator') return;
    const open = Boolean(event.detail.open);
    if (open) step = step === 0 || step === 5 ? 1 : step === 3 ? 4 : step;
    else step = step === 1 ? 0 : step === 2 || step === 4 ? 3 : step;
    persist();
    render();
  });
})();
