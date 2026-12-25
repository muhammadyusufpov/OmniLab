(() => {
  const vessels = {
    'Burette': {id: 'burette', capacity: 50},
    'Graduated Cylinder': {id: 'graduated_cylinder', capacity: 100},
    'Reagent Bottle': {id: 'reagent_bottle', capacity: 100},
    'Volumetric Flask': {id: 'volumetric_flask', capacity: 100, fixed: 100},
    'Separatory Funnel': {id: 'separatory_funnel', capacity: 100},
    'Distillation Flask': {id: 'distillation_flask', capacity: 100},
    'Round Bottom Flask': {id: 'round_bottom_flask', capacity: 100},
    'Florence Flask': {id: 'florence_flask', capacity: 100},
    'Dropping Funnel': {id: 'dropping_funnel', capacity: 50},
    'Sample Vial': {id: 'sample_vial', capacity: 25},
  };
  const limits = {
    'Evaporating Dish': 'Evaporation needs a validated heat and mass model. This tool cannot change the solution result yet.',
    'Crucible': 'Heating a solid needs a validated heat and material model. This tool cannot change the result yet.',
    'Mortar and Pestle': 'Crushing needs a supported solid sample. This lesson models only aqueous HCl and NaOH.',
    'Condenser': 'Condensation needs a validated vapor model. This tool cannot change the result yet.',
    'Gas Collection Jar': 'Gas collection needs a supported gas source. This lesson produces no modeled gas.',
    'Petri Dish': 'This lesson has no validated small-sample observation for a Petri dish.',
    'Desiccator': 'Drying needs a supported moisture model. This tool cannot change the result yet.',
  };
  const byId = (id) => document.getElementById(id);
  const panel = byId('measured-glassware');
  const form = byId('measured-glassware-prepare');
  const volumeInput = form.elements.namedItem('volume_ml');
  const sourceSelect = byId('measured-glassware-source');
  const amountInput = byId('measured-glassware-amount');
  const error = byId('measured-glassware-error');
  const routes = byId('measured-transfer-routes');
  const routeList = byId('measured-transfer-route-list');
  const actions = [];
  const storageKey = 'measuredGlassware:v1';
  const canRestore = !window.reactionDemo && !window.firstExperiment;
  let selected = null;
  let current = null;
  let generation = 0;
  let restoring = false;
  let visibleBeakers = 1;
  let selectedBeaker = 'b1';
  let replayIndex = 0;
  let lidOpen = false;
  let dripOpen = false;
  const capped = new Set(['Sample Vial', 'Reagent Bottle']);
  const lidButton = document.createElement('button');
  lidButton.type = 'button';
  lidButton.id = 'measured-glassware-lid';
  lidButton.className = 'glassware-lid-toggle';
  lidButton.hidden = true;
  panel.insertBefore(lidButton, form);
  function setLid(open) {
    lidOpen = Boolean(open);
    if (selected && capped.has(selected.label)) {
      window.omnilabLidOpen ||= {};
      window.omnilabLidOpen[selected.label] = lidOpen;
      lidButton.hidden = false;
      lidButton.textContent = lidOpen ? `Close ${selected.label} cap` : `Open ${selected.label} cap`;
      lidButton.setAttribute('aria-pressed', String(lidOpen));
    } else lidButton.hidden = true;
  }
  function changeLid(open) {
    if (selected?.label === 'Reagent Bottle') act({type: 'set_bottle_cap', open});
    else { setLid(open); save(); }
  }
  lidButton.addEventListener('click', () => changeLid(!lidOpen));
  window.addEventListener('omnilab:lid-set', (event) => {
    if (selected?.label !== event.detail.type || !capped.has(selected.label)) return;
    changeLid(event.detail.open);
  });
  const instruments = new Set(['Burette', 'Graduated Cylinder']);
  const emptyBeakers = {beakers: Object.fromEntries(['b1', 'b2', 'b3'].map((id) =>
    [id, {volume_ml: '0', acid_mmol: '0', base_mmol: '0'}]))};

  function save() {
    if (!canRestore || !selected) return;
    try {
      window.omnilabLabStorage.setItem(storageKey, JSON.stringify({
        tool: selected.label, actions, visibleBeakers, selectedBeaker, lidOpen,
      }));
    } catch (_) { /* The lab remains usable when browser storage is blocked. */ }
  }

  function forget() {
    if (!canRestore) return;
    try { window.omnilabLabStorage.removeItem(storageKey); } catch (_) { /* Storage may be blocked. */ }
  }

  function sourceChoices(result) {
    return [
      ...result.sources.map((source) => ({id: source.source_id, label: `${source.chemical} · ${source.remaining_ml} mL in ${source.vessel_label}`, volume: Number(source.remaining_ml), vessel: source.vessel})),
      ...Object.entries(result.beakers).slice(0, visibleBeakers).map(([id, beaker]) => ({
        id, label: `Beaker ${id.slice(1)} · ${beaker.volume_ml} mL`, volume: Number(beaker.volume_ml),
      })),
    ];
  }

  function updateSelection() {
    if (!current) return;
    const choices = sourceChoices(current);
    const previous = sourceSelect.value;
    sourceSelect.replaceChildren();
    choices.forEach((choice) => {
      const option = document.createElement('option');
      option.value = choice.id;
      option.textContent = choice.label;
      option.disabled = choice.volume < (choice.id.startsWith('b') ? 1 : choice.vessel === 'dropping_funnel' ? 0.05 : 0.1) || choice.id === selectedBeaker;
      sourceSelect.append(option);
    });
    const available = choices.filter((choice) => choice.volume >= (choice.id.startsWith('b') ? 1 : choice.vessel === 'dropping_funnel' ? 0.05 : 0.1) && choice.id !== selectedBeaker);
    sourceSelect.value = available.some((choice) => choice.id === previous) ? previous : (available[0]?.id || '');
    const source = current.sources.find((item) => item.source_id === sourceSelect.value);
    window.omnilabMeasuredSource = source && selected
      ? {type: selected.label, volume_ml: Number(source.remaining_ml), capacity_ml: Number(source.capacity_ml)} : null;
    const mixture = byId('current-mixture');
    if (mixture && selected) mixture.textContent = source
      ? `${source.vessel_label} · ${source.chemical} ${source.remaining_ml} mL left` : `${selected.label} · empty`;
    const transfer = byId('measured-glassware-transfer');
    transfer.hidden = available.length === 0;
    byId('measured-glassware-pour').disabled = available.length === 0;
    const chosen = available.find((choice) => choice.id === sourceSelect.value);
    const isDrip = source?.vessel === 'dropping_funnel';
    byId('measured-drip-rate-label').hidden = !isDrip;
    amountInput.max = String(Math.min(100, chosen?.volume || 100, isDrip ? 5 : 100));
    if (source?.vessel === 'burette') {
      amountInput.min = '0.1';
      amountInput.max = String(Math.min(5, chosen?.volume || 5));
      amountInput.step = '0.1';
      byId('measured-glassware-pour').textContent = 'Open stopcock';
    } else if (isDrip) {
      amountInput.min = '0.05';
      amountInput.step = '0.05';
      byId('measured-glassware-pour').textContent = 'Open tap';
    } else {
      amountInput.min = '1';
      amountInput.step = '1';
      byId('measured-glassware-pour').textContent = 'Transfer';
    }
    if (Number(amountInput.value) > Number(amountInput.max)) amountInput.value = amountInput.max;
    if (Number(amountInput.value) < Number(amountInput.min)) amountInput.value = amountInput.min;
    const reading = byId('measured-instrument-reading');
    const instrumentSource = current.sources.find((item) => item.source_id === sourceSelect.value && item.vessel === selected?.id)
      || current.sources.filter((item) => item.vessel === selected?.id).slice(-1)[0];
    reading.hidden = !instruments.has(selected?.label);
    reading.textContent = instrumentSource
      ? `${selected.label}: ${instrumentSource.remaining_ml} mL in the instrument · ${(Number(instrumentSource.initial_ml) - Number(instrumentSource.remaining_ml)).toFixed(1)} mL delivered`
      : `${selected?.label || 'Instrument'}: empty · 0 mL`;
  }

  function selectLatestInstrumentSource() {
    const source = current?.sources.filter((item) => item.vessel === selected?.id).slice(-1)[0];
    if (!source) return;
    sourceSelect.value = source.source_id;
    updateSelection();
  }

  function renderBeakers(result) {
    byId('measured-add-beaker').hidden = visibleBeakers >= 3;
    panel.querySelectorAll('[data-beaker]').forEach((button, index) => {
      const id = button.dataset.beaker;
      const beaker = result.beakers[id];
      button.hidden = index >= visibleBeakers;
      button.setAttribute('aria-pressed', String(id === selectedBeaker));
      button.textContent = `Beaker ${index + 1} · ${beaker.volume_ml} mL`;
    });
    const observations = byId('measured-observations');
    observations.replaceChildren();
    for (let index = 0; index < visibleBeakers; index += 1) {
      const id = `b${index + 1}`;
      const beakerState = result.beakers[id];
      const volume = Number(beakerState.volume_ml);
      const card = document.createElement('section');
      card.className = 'measured-observation';
      card.setAttribute('aria-label', `Beaker ${index + 1} observations`);
      if (id === selectedBeaker) card.classList.add('is-selected');
      const heading = document.createElement('strong');
      heading.textContent = `Beaker ${index + 1}`;
      card.append(heading);
      const details = document.createElement('p');
      details.textContent = volume > 0
        ? `${beakerState.volume_ml} mL · HCl ${beakerState.acid_mmol} mmol · NaOH ${beakerState.base_mmol} mmol`
        : 'Empty · 0 mL';
      card.append(details);
      if (volume > 0) {
        const outcome = document.createElement('p');
        outcome.textContent = `Theoretical NaCl: ${beakerState.theoretical_nacl_g} g`;
        card.append(outcome);
      }
      observations.append(card);
    }
    const beaker = result.beakers[selectedBeaker];
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: beaker}));
    byId('measured-glassware-result').textContent = Number(beaker.volume_ml) > 0
      ? `Beaker ${selectedBeaker.slice(1)}: ${beaker.volume_ml} mL · HCl ${beaker.acid_mmol} mmol · NaOH ${beaker.base_mmol} mmol · theoretical NaCl ${beaker.theoretical_nacl_g} g.`
      : `Beaker ${selectedBeaker.slice(1)}: empty. Prepare and transfer a solution.`;
  }

  function renderRoutes(result) {
    const transfers = (result.actions || []).filter((action) => action.type === 'transfer' || action.type === 'drip');
    routes.hidden = transfers.length === 0;
    routeList.replaceChildren();
    const sourceNames = new Map((result.sources || []).map((source) => [
      source.source_id, `${source.vessel_label} · ${source.chemical}`,
    ]));
    const name = (id) => id?.startsWith('b') ? `Beaker ${id.slice(1)}` : sourceNames.get(id);
    transfers.forEach((transfer) => {
      const from = name(transfer.source_id);
      const to = name(transfer.destination_id);
      if (!from || !to) return;
      const item = document.createElement('li');
      const path = document.createElement('span');
      path.textContent = `${from} → ${to}`;
      const amount = document.createElement('strong');
      amount.textContent = ` · ${transfer.volume_ml} mL${transfer.type === 'drip' ? ' by drops' : ''}`;
      item.append(path, amount);
      routeList.append(item);
    });
    routes.hidden = routeList.childElementCount === 0;
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function renderSequence(result) {
    const sequence = byId('measured-sequence');
    const list = byId('measured-sequence-steps');
    const history = result.actions || [];
    sequence.hidden = history.length === 0;
    list.replaceChildren();
    history.forEach((step, index) => {
      const item = document.createElement('li');
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.className = 'measured-sequence-choice';
      choice.setAttribute('aria-pressed', String(index === replayIndex));
      choice.addEventListener('click', () => showReplayStep(index));
      const number = document.createElement('span');
      number.className = 'measured-sequence-number';
      number.textContent = String(index + 1).padStart(2, '0');
      const content = document.createElement('div');
      const title = document.createElement('strong');
      const detail = document.createElement('p');
      if (step.type === 'set_bottle_cap') {
        title.textContent = `${step.open ? 'Open' : 'Close'} Reagent Bottle`;
        detail.textContent = 'The bottle contents stay the same.';
      } else if (step.type === 'prepare') {
        title.textContent = `Prepare ${step.chemical}`;
        detail.textContent = `${step.volume_ml} mL in source ${step.source_id}. ${step.sources_remaining_ml[step.source_id]} mL available.`;
      } else if (step.type === 'transfer' || step.type === 'drip') {
        const beaker = step.beakers[step.destination_id];
        title.textContent = `${step.type === 'drip' ? 'Add drops' : 'Transfer'} ${step.volume_ml} mL to Beaker ${step.destination_id.slice(1)}`;
        detail.textContent = `From ${step.source_id}. Calculated state: ${beaker.volume_ml} mL, HCl ${beaker.acid_mmol} mmol, NaOH ${beaker.base_mmol} mmol, theoretical NaCl ${beaker.theoretical_nacl_g} g.`;
      } else {
        title.textContent = 'Stir solution';
        detail.textContent = 'The calculated chemical amounts stay the same.';
      }
      content.append(title, detail);
      choice.append(number, content);
      item.append(choice);
      list.append(item);
    });
    if (history.length) showReplayStep(Math.min(replayIndex, history.length - 1));
  }

  function showReplayStep(index) {
    const history = current?.actions || [];
    if (index < 0 || index >= history.length) return;
    replayIndex = index;
    const step = history[index];
    byId('measured-replay-position').textContent = `Step ${index + 1} of ${history.length}`;
    byId('measured-replay-previous').disabled = index === 0;
    byId('measured-replay-next').disabled = index === history.length - 1;
    byId('measured-sequence-steps').querySelectorAll('.measured-sequence-choice').forEach((button, stepIndex) => {
      button.setAttribute('aria-pressed', String(stepIndex === index));
    });

    const action = byId('measured-replay-action');
    if (step.type === 'set_bottle_cap') {
      action.textContent = `Reagent Bottle cap ${step.open ? 'opened' : 'closed'}. Contents did not change.`;
    } else if (step.type === 'prepare') {
      action.textContent = `${step.chemical} source ${step.source_id} prepared. No beaker changed.`;
    } else if (step.type === 'transfer' || step.type === 'drip') {
      action.textContent = `${step.volume_ml} mL moved from ${step.source_id} to Beaker ${step.destination_id.slice(1)}. Calculated state after transfer:`;
    } else {
      action.textContent = 'Solution stirred. Calculated chemical amounts did not change.';
    }
    const state = byId('measured-replay-state');
    state.replaceChildren();
    Object.entries(step.beakers).forEach(([id, beaker]) => {
      const line = document.createElement('p');
      line.textContent = `Beaker ${id.slice(1)}: ${beaker.volume_ml} mL · HCl ${beaker.acid_mmol} mmol · NaOH ${beaker.base_mmol} mmol · theoretical NaCl ${beaker.theoretical_nacl_g} g`;
      state.append(line);
    });
    const balances = Object.entries(step.sources_remaining_ml || {});
    if (balances.length) {
      const line = document.createElement('p');
      line.textContent = `Sources left: ${balances.map(([id, volume]) => `${id} ${volume} mL`).join(' · ')}`;
      state.append(line);
    }
  }

  function render(result) {
    current = result;
    replayIndex = (result.actions || []).length - 1;
    updateSelection();
    renderBeakers(result);
    renderRoutes(result);
    renderSequence(result);
  }

  async function act(action) {
    const actionGeneration = generation;
    error.hidden = true;
    const transferSource = current?.sources.find((source) => source.source_id === action.source_id);
    const needsOpenCap = action.type === 'prepare' && capped.has(selected?.label)
      || action.type === 'transfer' && transferSource?.vessel === 'reagent_bottle';
    if (needsOpenCap && !lidOpen) {
      showError(`Open the ${selected.label} cap before filling or transferring liquid.`);
      return;
    }
    if (actions.length >= 24) {
      showError('This exercise supports up to 24 preparation and transfer actions. Reset to start again.');
      return;
    }
    for (const button of panel.querySelectorAll('button')) button.disabled = true;
    try {
      const response = await fetch(panel.dataset.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value,
        },
        body: JSON.stringify({actions: [...actions, action]}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The measured action could not run.');
      if (actionGeneration !== generation) return;
      actions.push(action);
      if (action.type === 'set_bottle_cap') setLid(result.bottle_cap_open);
      const source = current?.sources.find((item) => item.source_id === action.source_id);
      if (action.type === 'transfer' && source?.vessel === 'burette') {
        const progress = byId('measured-delivery-progress');
        progress.hidden = false;
        const count = Math.round(Number(action.volume_ml) * 10);
        for (let step = 1; step <= count; step += 1) {
          if (actionGeneration !== generation) return;
          progress.textContent = `Stopcock open · ${(step / 10).toFixed(1)} / ${Number(action.volume_ml).toFixed(1)} mL delivered`;
          await new Promise((resolve) => setTimeout(resolve, 35));
        }
        progress.textContent = `Stopcock closed · ${Number(action.volume_ml).toFixed(1)} mL delivered`;
      }
      render(result);
      if (action.type === 'prepare') {
        sourceSelect.value = `s${result.sources.length}`;
        updateSelection();
      }
      save();
    } catch (reason) {
      if (actionGeneration === generation) showError(reason.message || 'The measured action could not run.');
    } finally {
      if (actionGeneration === generation) {
        for (const button of panel.querySelectorAll('button')) button.disabled = false;
        if (current) updateSelection();
        if (current?.actions?.length) showReplayStep(replayIndex);
      }
    }
  }

  async function drip() {
    if (dripOpen || !current || !amountInput.reportValidity() || !sourceSelect.value) return;
    if (actions.length >= 24) {
      showError('This exercise supports up to 24 preparation and transfer actions. Reset to start again.');
      return;
    }
    const sourceId = sourceSelect.value;
    const destinationId = selectedBeaker;
    const source = current.sources.find((item) => item.source_id === sourceId);
    if (source?.vessel !== 'dropping_funnel') return;
    const targetDrops = Math.min(Math.round(Number(amountInput.value) * 20), Math.floor(Number(source.remaining_ml) * 20));
    if (!targetDrops) return;
    const rate = Number(byId('measured-drip-rate').value);
    const actionGeneration = generation;
    const progress = byId('measured-delivery-progress');
    const close = byId('measured-drip-close');
    const controls = [...panel.querySelectorAll('button')].filter((button) => button !== close);
    const fields = [sourceSelect, amountInput, byId('measured-drip-rate')];
    error.hidden = true;
    dripOpen = true;
    close.hidden = false;
    progress.hidden = false;
    controls.forEach((button) => { button.disabled = true; });
    fields.forEach((field) => { field.disabled = true; });
    let delivered = 0;
    try {
      for (let drop = 1; dripOpen && drop <= targetDrops; drop += 1) {
        const volume = (drop / 20).toFixed(2);
        const action = {type: 'drip', source_id: sourceId, destination_id: destinationId, volume_ml: volume};
        const response = await fetch(panel.dataset.apiUrl, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value},
          body: JSON.stringify({actions: [...(delivered ? actions.slice(0, -1) : actions), action]}),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'The drop could not be delivered.');
        if (actionGeneration !== generation) return;
        // The last action is this tap opening. Replace its cumulative amount after each confirmed drop.
        if (delivered) actions.pop();
        actions.push(action);
        delivered = drop;
        render(result);
        progress.textContent = `Tap open · ${drop} drop${drop === 1 ? '' : 's'} · ${volume} mL delivered · ${result.sources.find((item) => item.source_id === sourceId).remaining_ml} mL left`;
        controls.forEach((button) => { button.disabled = true; });
        save();
        if (drop < targetDrops && dripOpen) await new Promise((resolve) => setTimeout(resolve, 1000 / rate));
      }
    } catch (reason) {
      if (actionGeneration === generation) showError(reason.message || 'The tap stopped.');
    } finally {
      if (actionGeneration === generation) {
        dripOpen = false;
        close.hidden = true;
        fields.forEach((field) => { field.disabled = false; });
        controls.forEach((button) => { button.disabled = false; });
        if (current) updateSelection();
        progress.textContent = `Tap closed · ${delivered} drop${delivered === 1 ? '' : 's'} delivered`;
      }
    }
  }

  window.addEventListener('omnilab:glassware-selected', (event) => {
    const next = vessels[event.detail.type] || null;
    if (current && instruments.has(selected?.label) && instruments.has(event.detail.type)) {
      selected = {...next, label: event.detail.type};
      byId('measured-delivery-progress').hidden = true;
      panel.hidden = false;
      form.hidden = false;
      byId('measured-vessels').hidden = false;
      byId('measured-glassware-tool').textContent = `${selected.label} · calibrated model for HCl and NaOH only. Read the current volume below.`;
      volumeInput.max = String(selected.capacity);
      volumeInput.value = String(selected.capacity);
      volumeInput.readOnly = false;
      render(current);
      selectLatestInstrumentSource();
      save();
      return;
    }
    if (!restoring) forget();
    generation += 1;
    actions.length = 0;
    current = null;
    replayIndex = 0;
    byId('measured-sequence').hidden = true;
    byId('measured-sequence-steps').replaceChildren();
    visibleBeakers = 1;
    selectedBeaker = 'b1';
    window.omnilabMeasuredSource = null;
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: null}));
    sourceSelect.replaceChildren();
    routes.hidden = true;
    routeList.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
    byId('measured-instrument-reading').hidden = true;
    dripOpen = false;
    byId('measured-drip-close').hidden = true;
    byId('measured-drip-rate-label').hidden = true;
    byId('measured-delivery-progress').hidden = true;
    error.hidden = true;
    for (const button of panel.querySelectorAll('button')) button.disabled = false;
    selected = next;
    if (selected) selected.label = event.detail.type;
    setLid(false);
    byId('measured-instrument-reading').hidden = !instruments.has(selected?.label);
    if (instruments.has(selected?.label)) byId('measured-instrument-reading').textContent = `${selected.label}: empty · 0 mL`;
    panel.hidden = !event.detail.type || ['Mortar and Pestle', 'Petri Dish', 'Desiccator', 'Evaporating Dish', 'Crucible', 'Condenser', 'Gas Collection Jar'].includes(event.detail.type);
    form.hidden = !selected;
    byId('measured-vessels').hidden = !selected;
    if (selected) renderBeakers(emptyBeakers);
    byId('measured-glassware-reset').hidden = !selected;
    if (!event.detail.type) return;
    byId('measured-glassware-title').textContent = selected ? 'Measure a neutralization' : 'Tool boundary';
    byId('measured-glassware-tool').textContent = selected
      ? `${event.detail.type} · hold and transfer a modeled HCl or NaOH solution. Volume and result come from the calculation below; the canvas is a visual aid. Heating, separation and distillation are not modeled.`
      : limits[event.detail.type] || 'No validated action is available for this tool.';
    if (!selected) return;
    volumeInput.max = String(selected.capacity);
    volumeInput.value = String(selected.fixed || selected.capacity);
    volumeInput.readOnly = Boolean(selected.fixed);
    amountInput.max = String(selected.id === 'dropping_funnel' ? 5 : selected.capacity);
    amountInput.value = String(Math.min(10, Number(amountInput.max)));
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!selected || !form.reportValidity()) return;
    const values = new FormData(form);
    act({type: 'prepare', vessel: selected.id, chemical: values.get('chemical'),
      molarity: values.get('molarity'), volume_ml: values.get('volume_ml')});
  });
  byId('measured-glassware-pour').addEventListener('click', () => {
    if (!current || !amountInput.reportValidity() || !sourceSelect.value) return;
    if (current.sources.some((item) => item.source_id === sourceSelect.value && item.vessel === 'dropping_funnel')) {
      drip();
      return;
    }
    act({type: 'transfer', source_id: sourceSelect.value, destination_id: selectedBeaker, volume_ml: amountInput.value});
  });
  byId('measured-drip-close').addEventListener('click', () => { dripOpen = false; });
  byId('measured-add-beaker').addEventListener('click', () => {
    if (visibleBeakers >= 3) return;
    visibleBeakers += 1;
    selectedBeaker = `b${visibleBeakers}`;
    renderBeakers(current || emptyBeakers);
    save();
  });
  panel.querySelectorAll('[data-beaker]').forEach((button) => button.addEventListener('click', () => {
    selectedBeaker = button.dataset.beaker;
    renderBeakers(current || emptyBeakers);
    if (current) updateSelection();
    save();
  }));
  sourceSelect.addEventListener('change', () => {
    const source = current?.sources.find((item) => item.source_id === sourceSelect.value);
    if (source) {
      byId('current-mixture').textContent = `${source.vessel_label} · ${source.chemical} ${source.remaining_ml} mL left`;
      window.omnilabMeasuredSource = {type: selected.label, volume_ml: Number(source.remaining_ml), capacity_ml: Number(source.capacity_ml)};
    }
    if (current) updateSelection();
  });
  byId('measured-replay-previous').addEventListener('click', () => showReplayStep(replayIndex - 1));
  byId('measured-replay-next').addEventListener('click', () => showReplayStep(replayIndex + 1));
  byId('measured-glassware-reset').addEventListener('click', () => {
    forget();
    generation += 1;
    actions.length = 0;
    current = null;
    replayIndex = 0;
    byId('measured-sequence').hidden = true;
    byId('measured-sequence-steps').replaceChildren();
    visibleBeakers = 1;
    selectedBeaker = 'b1';
    window.omnilabMeasuredSource = null;
    window.dispatchEvent(new CustomEvent('omnilab:measured-beaker', {detail: null}));
    error.hidden = true;
    sourceSelect.replaceChildren();
    routes.hidden = true;
    routeList.replaceChildren();
    byId('measured-glassware-transfer').hidden = true;
    renderBeakers(emptyBeakers);
    byId('measured-instrument-reading').hidden = !instruments.has(selected?.label);
    if (instruments.has(selected?.label)) byId('measured-instrument-reading').textContent = `${selected.label}: empty · 0 mL`;
    byId('measured-delivery-progress').hidden = true;
    if (selected) byId('current-mixture').textContent = `${selected.label} · empty`;
    setLid(false);
  });

  document.addEventListener('DOMContentLoaded', async () => {
    if (!canRestore) return;
    let saved;
    try { saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null'); }
    catch (_) { forget(); return; }
    if (!saved) return;
    if (!saved.tool || !vessels[saved.tool] || !Array.isArray(saved.actions)
        || saved.actions.length > 24 || !Number.isInteger(saved.visibleBeakers)
        || saved.visibleBeakers < 1 || saved.visibleBeakers > 3
        || !['b1', 'b2', 'b3'].slice(0, saved.visibleBeakers).includes(saved.selectedBeaker)) {
      forget();
      return;
    }
    const initialGeneration = generation;
    for (let attempt = 0; attempt < 50 && typeof window.selectGlassware !== 'function'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (generation !== initialGeneration) return;
    if (typeof window.selectGlassware !== 'function') {
      showError('This saved experiment could not be reopened. Reload the lab.');
      return;
    }
    restoring = true;
    try { window.selectGlassware(saved.tool); }
    finally { restoring = false; }
    if (!selected) return;
    setLid(Boolean(saved.lidOpen));
    const restoreGeneration = generation;
    try {
      const response = await fetch(panel.dataset.apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': form.querySelector('[name=csrfmiddlewaretoken]').value,
        },
        body: JSON.stringify({actions: saved.actions}),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 400) forget();
        throw new Error(result.error || 'Saved experiment could not be reopened.');
      }
      if (restoreGeneration !== generation || actions.length) return;
      actions.push(...saved.actions);
      visibleBeakers = saved.visibleBeakers;
      selectedBeaker = saved.selectedBeaker;
      render(result);
      if (selected.label === 'Reagent Bottle') setLid(result.bottle_cap_open);
      selectLatestInstrumentSource();
      save();
    } catch (_) {
      if (restoreGeneration !== generation) return;
      showError('This saved experiment could not be reopened. Reload the lab or reset to start again.');
    }
  });
})();
