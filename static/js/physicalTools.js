(() => {
  const api = window.omnilabPhysicalTools;
  const panel = document.getElementById('physical-tool');
  const storageKey = 'physicalTools:v1';
  if (!api || !panel) return;
  let selected = null;
  let currentResult = null;
  let crucibleLidOpen = false;
  let updateCrucibleLid = null;
  let phaseTimer = null;
  let burnerChangeListener = null;
  window.addEventListener('omnilab:lid-set', (event) => {
    if (selected !== 'Crucible' || event.detail.type !== 'Crucible') return;
    crucibleLidOpen = Boolean(event.detail.open);
    updateCrucibleLid?.();
    saveCrucibleLid();
  });
  function saveCrucibleLid() {
    try {
      const saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null');
      if (saved?.tool === 'Crucible') window.omnilabLabStorage.setItem(storageKey, JSON.stringify({...saved, lidOpen: crucibleLidOpen}));
    } catch (_) { /* Page still works. */ }
  }
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const clear = () => {
    try { window.omnilabLabStorage.removeItem(storageKey); } catch (_) { /* Page still works. */ }
  };
  function drawPhaseChart(container, data) {
    container.replaceChildren();
    container.hidden = !data?.chart;
    if (!data?.chart) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 280 124');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${data.phase === 'vapor' ? 'Water evaporated' : 'Steam condensed'} rises from 0 to ${data.chart.at(-1).changedG.toFixed(3)} grams as heat changes from 0 to ${data.chart.at(-1).heatJ.toFixed(1)} joules.`);
    const axis = document.createElementNS(svg.namespaceURI, 'path');
    axis.setAttribute('d', 'M 36 12 V 94 H 270');
    axis.setAttribute('class', 'physical-tool-chart-axis');
    const maxHeat = data.chart.at(-1).heatJ;
    const maxMass = data.chart.at(-1).changedG;
    const line = document.createElementNS(svg.namespaceURI, 'polyline');
    line.setAttribute('points', data.chart.map((point) => `${36 + 234 * point.heatJ / maxHeat},${94 - 72 * point.changedG / maxMass}`).join(' '));
    line.setAttribute('class', 'physical-tool-chart-line');
    const dot = document.createElementNS(svg.namespaceURI, 'circle');
    dot.setAttribute('cx', '270');
    dot.setAttribute('cy', '22');
    dot.setAttribute('r', '4');
    dot.setAttribute('class', 'physical-tool-chart-dot');
    svg.append(axis, line, dot);
    container.append(el('p', 'physical-tool-chart-title', `${data.phase === 'vapor' ? 'Water evaporated' : 'Steam condensed'} · heat changed`), svg,
      el('p', 'physical-tool-chart-caption', `0–${maxHeat.toFixed(1)} J · 0–${maxMass.toFixed(3)} g · 100 °C throughout`));
  }
  function draw(tool, saved) {
    clearTimeout(phaseTimer);
    phaseTimer = null;
    if (burnerChangeListener) document.removeEventListener('lab:burner-changed', burnerChangeListener);
    const lesson = api.lessons[tool];
    selected = lesson ? tool : null;
    currentResult = tool === 'Condenser' ? null : saved?.result || null;
    window.omnilabPhysicalView = currentResult ? {type: tool, fraction: currentResult.fraction, phase: currentResult.phase} : null;
    panel.hidden = !lesson;
    panel.replaceChildren();
    if (!lesson) return;
    panel.append(el('span', 'measured-glassware-kicker', 'BOUNDED EXERCISE'));
    panel.append(el('h2', '', lesson.title));
    panel.append(el('p', '', lesson.material));
    const supplyStatus = tool === 'Condenser' ? el('p', 'physical-tool-supply') : null;
    const updateSupply = () => {
      if (!supplyStatus) return;
      const supply = window.omnilabCondenser?.getSupply();
      supplyStatus.textContent = supply?.availableG > 0
        ? `${supply.availableG.toFixed(3)} g heated vapor available · ${supply.collectedG.toFixed(3)} g water in receiver`
        : `${(supply?.collectedG || 0).toFixed(3)} g water in receiver · No heated vapor remains`;
    };
    if (supplyStatus) { updateSupply(); panel.append(supplyStatus); }
    if (tool === 'Crucible') {
      crucibleLidOpen = Boolean(saved?.lidOpen);
      window.omnilabLidOpen ||= {};
      window.omnilabLidOpen.Crucible = crucibleLidOpen;
      const lid = el('button', 'glassware-lid-toggle');
      lid.type = 'button';
      const updateLid = () => {
        lid.textContent = crucibleLidOpen ? 'Close crucible lid' : 'Open crucible lid';
        lid.setAttribute('aria-pressed', String(crucibleLidOpen));
        window.omnilabLidOpen.Crucible = crucibleLidOpen;
      };
      updateCrucibleLid = updateLid;
      lid.addEventListener('click', () => { crucibleLidOpen = !crucibleLidOpen; updateLid(); saveCrucibleLid(); });
      updateLid();
      panel.append(lid);
    }
    const form = el('form');
    form.id = 'physical-tool-form';
    for (const field of lesson.fields) {
      const label = el('label', '', field.label);
      const input = el('input');
      input.type = 'number';
      input.name = field.name;
      input.min = String(field.min);
      input.max = String(field.max);
      input.step = String(field.step);
      input.value = String(saved?.input?.[field.name] ?? field.value);
      input.required = true;
      label.append(input);
      form.append(label);
    }
    const button = el('button', '', lesson.action);
    button.type = 'submit';
    form.append(button);
    panel.append(form);
    const error = el('p', 'physical-tool-error');
    error.id = 'physical-tool-error';
    error.setAttribute('role', 'alert');
    error.hidden = true;
    const stage = el('div', 'physical-tool-stage');
    stage.setAttribute('role', 'img');
    const fill = el('span', 'physical-tool-fill');
    stage.append(fill);
    const result = el('p', 'physical-tool-result');
    result.setAttribute('role', 'status');
    result.setAttribute('aria-live', 'polite');
    const detail = el('p', 'physical-tool-detail');
    const chart = el('div', 'physical-tool-chart');
    drawPhaseChart(chart, currentResult);
    stage.hidden = result.hidden = detail.hidden = !currentResult;
    if (currentResult) {
      fill.style.width = `${Math.min(100, Math.max(0, currentResult.fraction * 100))}%`;
      stage.setAttribute('aria-label', currentResult.result);
      result.textContent = currentResult.result;
      detail.textContent = currentResult.detail;
    }
    panel.append(error, stage, result, detail, chart);
    panel.append(el('p', 'physical-tool-boundary', lesson.safety));
    const sources = el('p', 'physical-tool-boundary', 'Calculated learning aid. Use only for this stated sample and setup. It is not a verified simulation or a replacement for supervision.');
    panel.append(sources);
    const source = el('a', 'physical-tool-source', 'Model source: OpenStax');
    source.href = lesson.source;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    panel.append(source);
    if (lesson.extraSource) {
      const extra = el('a', 'physical-tool-source', 'Water vapor table: OpenStax');
      extra.href = lesson.extraSource;
      extra.target = '_blank';
      extra.rel = 'noopener noreferrer';
      panel.append(extra);
    }
    if (lesson.lawSource) {
      const law = el('a', 'physical-tool-source', 'Gas law: OpenStax');
      law.href = lesson.lawSource;
      law.target = '_blank';
      law.rel = 'noopener noreferrer';
      panel.append(law);
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (phaseTimer) return;
      error.hidden = true;
      if (tool === 'Crucible' && !crucibleLidOpen) {
        error.textContent = 'Open the crucible lid before heating the sample.';
        error.hidden = false;
        return;
      }
      if ((tool === 'Crucible' || tool === 'Evaporating Dish') && !window.omnilabIsBurnerActive?.()) {
        error.textContent = 'Place this heat-safe vessel above the Bunsen burner on a proper support before applying heat.';
        error.hidden = false;
        return;
      }
      if (tool === 'Crucible' && !window.omnilabBurnerHighHeat?.()) {
        error.textContent = 'Use high gas with the air collar fully open for this high-heat crucible exercise.';
        error.hidden = false;
        return;
      }
      if (!form.reportValidity()) return;
      const input = Object.fromEntries(new FormData(form));
      const context = tool === 'Condenser' ? window.omnilabCondenser?.getSupply()
        : tool === 'Evaporating Dish' ? {heatFactor: window.omnilabBurnerHeatFactor?.()} : undefined;
      const next = api.calculate(tool, input, context);
      if (next.error) {
        error.textContent = next.error;
        error.hidden = false;
        stage.hidden = result.hidden = detail.hidden = true;
        drawPhaseChart(chart, null);
        currentResult = null;
        window.omnilabPhysicalView = null;
        clear();
        return;
      }
      const finish = () => {
        phaseTimer = null;
        button.disabled = false;
        if ((tool === 'Crucible' || tool === 'Evaporating Dish') && !window.omnilabIsBurnerActive?.()) {
          error.textContent = 'Heating stopped. Turn on the burner and try again.';
          error.hidden = false;
          result.hidden = true;
          return;
        }
        if (tool === 'Condenser' && !window.omnilabCondenser?.collect(next.changedG)) {
          error.textContent = 'The heated vapor changed. Check the amount and try again.';
          error.hidden = false;
          result.hidden = true;
          updateSupply();
          return;
        }
        currentResult = next;
        if (tool === 'Condenser') window.omnilabCondenserEffectUntil = performance.now() + 1800;
        window.omnilabPhysicalView = {type: tool, fraction: next.fraction, phase: next.phase};
        fill.style.width = `${Math.min(100, Math.max(0, next.fraction * 100))}%`;
        stage.setAttribute('aria-label', next.result);
        result.textContent = next.result;
        detail.textContent = next.detail;
        stage.hidden = result.hidden = detail.hidden = false;
        drawPhaseChart(chart, next);
        updateSupply();
        const mixture = document.getElementById('current-mixture');
        if (mixture) mixture.textContent = `${tool} · ${next.result}`;
        if (tool !== 'Condenser') {
          try { window.omnilabLabStorage.setItem(storageKey, JSON.stringify({tool, input, result: next, lidOpen: crucibleLidOpen})); } catch (_) { /* Page still works. */ }
        }
        window.omnilabMarkLabDirty?.();
      };
      if (next.visualMs && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        currentResult = null;
        window.omnilabPhysicalView = null;
        button.disabled = true;
        result.textContent = `${tool === 'Condenser' ? 'Cooling vapor' : 'Heating water'} · ${next.modelSeconds.toFixed(2)} model seconds`;
        result.hidden = false;
        stage.hidden = detail.hidden = true;
        drawPhaseChart(chart, null);
        phaseTimer = setTimeout(finish, next.visualMs);
      } else finish();
    });
    burnerChangeListener = () => {
      if (selected !== tool || (tool !== 'Crucible' && tool !== 'Evaporating Dish') || !phaseTimer) return;
      clearTimeout(phaseTimer);
      phaseTimer = null;
      button.disabled = false;
      result.hidden = true;
      error.textContent = 'Burner setting changed. Heating stopped; start this step again.';
      error.hidden = false;
    };
    document.addEventListener('lab:burner-changed', burnerChangeListener);
  }
  window.addEventListener('omnilab:glassware-selected', (event) => {
    if (event.detail.type !== selected) clear();
    draw(event.detail.type);
  });
  document.addEventListener('DOMContentLoaded', async () => {
    let saved;
    try { saved = JSON.parse(window.omnilabLabStorage.getItem(storageKey) || 'null'); } catch (_) { clear(); return; }
    if (!saved || saved.tool === 'Condenser' || !api.lessons[saved.tool] || !saved.input || !saved.result) {
      if (saved?.tool === 'Condenser') clear();
      return;
    }
    const checked = api.calculate(saved.tool, saved.input);
    if (checked.error) { clear(); return; }
    for (let attempt = 0; attempt < 50 && typeof window.selectGlassware !== 'function'; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (typeof window.selectGlassware !== 'function') return;
    window.selectGlassware(saved.tool);
    draw(saved.tool, {input: saved.input, result: checked, lidOpen: saved.lidOpen});
    try { window.omnilabLabStorage.setItem(storageKey, JSON.stringify({tool: saved.tool, input: saved.input, result: checked, lidOpen: saved.lidOpen})); } catch (_) { /* Page still works. */ }
  });
})();
