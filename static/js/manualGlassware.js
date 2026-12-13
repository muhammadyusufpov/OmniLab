(() => {
  const panel = document.getElementById('manual-tool');
  const lessons = {
    'Mortar and Pestle': {
      title: 'Crush a dry sample',
      start: 'Place the coarse, inert practice sample in the mortar.',
      actions: [
        ['Place sample', 'A coarse practice sample is in the mortar.'],
        ['Grind sample', 'The pestle has crushed the sample into smaller pieces.'],
        ['Collect sample', 'The crushed practice sample has been collected.'],
      ],
      limit: 'This is a handling exercise. It does not calculate particle size or a chemical reaction.',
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
      start: 'Place an already dry practice sample inside the chamber.',
      actions: [
        ['Place dry sample', 'The dry practice sample is in the chamber.'],
        ['Seal chamber', 'The lid is closed around the dry sample.'],
        ['Open chamber', 'The chamber is open.'],
        ['Remove sample', 'The sample has been removed.'],
      ],
      limit: 'This exercise models enclosure only. It does not calculate moisture removal or drying time.',
    },
  };
  let selected = null;
  let step = 0;
  const storageKey = 'manualGlassware:v1';
  try {
    const saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null');
    if (saved && Object.hasOwn(lessons, saved.selected) && Number.isInteger(saved.step)
        && saved.step >= 0 && saved.step <= lessons[saved.selected].actions.length) {
      selected = saved.selected;
      step = saved.step;
      panel.hidden = false;
      render();
    }
  } catch (_) { /* Ignore invalid or unavailable storage. */ }

  function persist() {
    try {
      if (selected) window.omnilabLabStorage.setItem(storageKey, JSON.stringify({selected, step}));
      else window.omnilabLabStorage.removeItem(storageKey);
    } catch (_) { /* Storage may be unavailable. */ }
  }

  function render() {
    if (!selected) return;
    const lesson = lessons[selected];
    const mixture = document.getElementById('current-mixture');
    if (mixture) mixture.textContent = `${selected} · ${step === 0 || step === lesson.actions.length ? 'empty' : 'practice sample'}`;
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
    const status = document.createElement('p');
    status.id = 'manual-tool-status';
    status.setAttribute('role', 'status');
    status.textContent = step === 0 ? lesson.start : lesson.actions[step - 1][1];
    const controls = document.createElement('div');
    controls.className = 'manual-tool-actions';
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = step < lesson.actions.length ? lesson.actions[step][0] : 'Start again';
    next.addEventListener('click', () => {
      step = step < lesson.actions.length ? step + 1 : 0;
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
    panel.hidden = !selected;
    persist();
    if (selected) render();
  });
})();
