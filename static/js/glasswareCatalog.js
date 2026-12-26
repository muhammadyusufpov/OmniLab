(() => {
  const items = [
    ['Volumetric Flask', 'For preparing a solution to one marked volume.', 'measurer'],
    ['Round Bottom Flask', 'For even heating in a supported setup.', 'reaction_vessel'],
    ['Florence Flask', 'For holding and heating liquids.', 'reaction_vessel'],
    ['Separatory Funnel', 'For separating immiscible liquid layers.', 'separator'],
    ['Dropping Funnel', 'For adding liquid in small portions.', 'dispenser'],
    ['Reagent Bottle', 'For storing a labelled reagent.', 'storage'],
    ['Evaporating Dish', 'For evaporating a small liquid sample.', 'heater'],
    ['Crucible', 'For heating a small solid sample.', 'heater'],
    ['Mortar and Pestle', 'For crushing a solid sample.', 'grinder'],
    ['Condenser', 'For cooling vapor in distillation.', 'condenser'],
    ['Distillation Flask', 'For heating a mixture during distillation.', 'reaction_vessel'],
    ['Gas Collection Jar', 'For collecting gas in a supported setup.', 'storage'],
    ['Petri Dish', 'For holding a small sample.', 'storage'],
    ['Sample Vial', 'For storing a small labelled sample.', 'storage'],
    ['Desiccator', 'For keeping a sample dry.', 'storage'],
  ];
  const byId = (id) => document.getElementById(id);
  const backdrop = byId('lab-catalog-backdrop');
  const dialogs = ['glassware-dialog', 'measurement-dialog', 'experimental-dialog'];
  const common = byId('sub-panel-apparatus');
  const triggers = ['trigger-glassware', 'trigger-measurement', 'trigger-experimental', 'trigger-apparatus'];
  const grid = byId('glassware-grid');
  const atlas = grid.dataset.atlasUrl;
  const commonAtlas = grid.dataset.commonAtlasUrl;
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
  const roles = Object.fromEntries(items.map(([name, , role]) => [name, role]));
  items.forEach(([name, use, role], index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lab-catalog-card';
    button.dataset.role = role;
    button.setAttribute('aria-label', `Place ${name} in the lab workspace`);
    const photo = document.createElement('span');
    photo.className = 'lab-catalog-photo';
    photo.style.backgroundImage = `url(${atlas})`;
    photo.style.backgroundPosition = `${(index % 5) * 25}% ${Math.floor(index / 5) * 50}%`;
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
    ['opt-flask', 'Erlenmeyer Flask', 'Holds and swirls a liquid sample.', 'reaction_vessel'], ['opt-tube', 'Graduated Test Tube', 'Holds a small sample with volume marks.', 'reaction_vessel'],
    ['opt-beaker', 'Laboratory Beaker', 'Holds and pours a liquid sample.', 'reaction_vessel'], ['opt-burner', 'Bunsen Burner', 'Heats compatible vessels above a flame on a proper support. Calculations run only for supported samples.', 'heater'],
    ['opt-cylinder', 'Graduated Cylinder', 'Measures liquid volume with graduation marks.', 'measurer'], ['tool-clamp', 'Clamp stand', 'Holds a compatible vessel in place.', 'storage'],
    ['tool-watch-glass', 'Watch glass', 'Covers a compatible vessel.', 'storage'], ['tool-pipette', 'Pipette', 'Takes a small sample in a supported setup.', 'dispenser'],
    ['tool-stir', 'Glass stirring rod', 'Stirs the selected liquid.', 'stirrer'], ['tool-filter', 'Filter funnel', 'Filters a supported precipitate.', 'separator'],
  ];
  commonItems.forEach(([id, name, use, role], index) => {
    roles[name] = role;
    const button = byId(id);
    button.dataset.role = role;
    const photo = document.createElement('span');
    photo.className = 'lab-catalog-photo';
    photo.style.backgroundImage = `url("${commonAtlas}")`;
    photo.style.backgroundPosition = `${(index % 5) * 25}% ${Math.floor(index / 5) * 100}%`;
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
  window.omnilabApparatusRoles = Object.freeze(roles);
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
