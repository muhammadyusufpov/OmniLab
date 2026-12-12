(() => {
  const items = [
    ['Volumetric Flask', 'For preparing a solution to one marked volume.'],
    ['Round Bottom Flask', 'For even heating in a supported setup.'],
    ['Florence Flask', 'For holding and heating liquids.'],
    ['Separatory Funnel', 'For separating immiscible liquid layers.'],
    ['Dropping Funnel', 'For adding liquid in small portions.'],
    ['Reagent Bottle', 'For storing a labelled reagent.'],
    ['Evaporating Dish', 'For evaporating a small liquid sample.'],
    ['Crucible', 'For heating a small solid sample.'],
    ['Mortar and Pestle', 'For crushing a solid sample.'],
    ['Condenser', 'For cooling vapor in distillation.'],
    ['Distillation Flask', 'For heating a mixture during distillation.'],
    ['Gas Collection Jar', 'For collecting gas in a supported setup.'],
    ['Petri Dish', 'For holding a small sample.'],
    ['Sample Vial', 'For storing a small labelled sample.'],
    ['Desiccator', 'For keeping a sample dry.'],
  ];
  const byId = (id) => document.getElementById(id);
  const backdrop = byId('lab-catalog-backdrop');
  const dialogs = ['glassware-dialog', 'measurement-dialog', 'experimental-dialog'];
  const common = byId('sub-panel-apparatus');
  const triggers = ['trigger-glassware', 'trigger-measurement', 'trigger-experimental', 'trigger-apparatus'];
  const grid = byId('glassware-grid');
  const photoRoot = grid.dataset.photoRoot;
  const slug = (name) => name.toLowerCase().replaceAll(' ', '-');
  let active = null;
  let returnFocus = null;

  function close() {
    dialogs.forEach((id) => { byId(id).hidden = true; });
    common.style.display = 'none';
    backdrop.hidden = true;
    triggers.forEach((id) => {
      byId(id).classList.remove('active');
      byId(id).setAttribute('aria-expanded', 'false');
    });
    active = null;
    if (returnFocus) returnFocus.focus();
  }
  function open(id, trigger) {
    close();
    document.querySelectorAll('.floating-popover-panel').forEach((panel) => { panel.style.display = 'none'; });
    returnFocus = trigger;
    active = id;
    backdrop.hidden = false;
    trigger.classList.add('active');
    trigger.setAttribute('aria-expanded', 'true');
    if (id === 'sub-panel-apparatus') {
      common.style.display = 'block';
      common.querySelector('.apparatus-option-card').focus();
    } else {
      const dialog = byId(id);
      dialog.hidden = false;
      (dialog.querySelector('button') || dialog).focus();
    }
  }
  items.forEach(([name, use]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lab-catalog-card';
    button.setAttribute('aria-label', `Place ${name} in the lab workspace`);
    const photo = document.createElement('span');
    photo.className = 'lab-catalog-photo';
    if (name === 'Gas Collection Jar') {
      photo.classList.add('lab-catalog-photo-unavailable');
      photo.textContent = 'Photo unavailable';
    } else {
      photo.style.backgroundImage = `url("${photoRoot}glassware/${slug(name)}.jpg")`;
    }
    photo.setAttribute('role', 'img');
    photo.setAttribute('aria-label', name);
    const label = document.createElement('strong');
    label.textContent = name;
    const explanation = document.createElement('span');
    explanation.className = 'lab-catalog-use';
    explanation.textContent = use;
    button.append(photo, label, explanation);
    button.addEventListener('click', () => {
      window.selectGlassware(name);
      close();
      byId('lab-canvas').setAttribute('tabindex', '-1');
      byId('lab-canvas').focus();
    });
    grid.append(button);
  });
  const commonItems = [
    ['opt-flask', 'Erlenmeyer Flask', 'Holds and swirls a liquid sample.'], ['opt-tube', 'Graduated Test Tube', 'Holds a small sample with volume marks.'],
    ['opt-beaker', 'Laboratory Beaker', 'Holds and pours a liquid sample.'], ['opt-burner', 'Bunsen Burner', 'Provides a flame; heat effects are not modeled.'],
    ['opt-cylinder', 'Graduated Cylinder', 'Measures liquid volume with graduation marks.'], ['tool-clamp', 'Clamp stand', 'Holds a compatible vessel in place.'],
    ['tool-watch-glass', 'Watch glass', 'Covers a compatible vessel.'], ['tool-pipette', 'Pipette', 'Takes a small sample in a supported setup.'],
    ['tool-stir', 'Glass stirring rod', 'Stirs the selected liquid.'], ['tool-filter', 'Filter funnel', 'Filters a supported precipitate.'],
  ];
  commonItems.forEach(([id, name, use]) => {
    const button = byId(id);
    const photo = document.createElement('span');
    photo.className = 'lab-catalog-photo';
    const photoName = id === 'tool-stir' ? 'stirring-rod' : slug(name);
    photo.style.backgroundImage = `url("${photoRoot}common/${photoName}.jpg")`;
    photo.setAttribute('role', 'img');
    photo.setAttribute('aria-label', name);
    const label = document.createElement('strong');
    label.className = 'apparatus-card-name';
    label.textContent = name;
    const explanation = document.createElement('span');
    explanation.className = 'lab-catalog-use';
    explanation.textContent = use;
    button.replaceChildren(photo, label, explanation);
    button.addEventListener('click', () => setTimeout(close, 0));
  });
  const triggerToDialog = {
    'trigger-glassware': 'glassware-dialog',
    'trigger-measurement': 'measurement-dialog',
    'trigger-experimental': 'experimental-dialog',
    'trigger-apparatus': 'sub-panel-apparatus',
  };
  triggers.forEach((id) => byId(id).addEventListener('click', (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const target = triggerToDialog[id];
    if (active === target) close(); else open(target, event.currentTarget);
  }, true));
  dialogs.forEach((id) => byId(id).addEventListener('click', (event) => event.stopPropagation()));
  common.addEventListener('click', (event) => event.stopPropagation());
  backdrop.addEventListener('click', close);
  document.querySelectorAll('.lab-catalog-close').forEach((button) => button.addEventListener('click', close));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && active) close();
  });
})();
