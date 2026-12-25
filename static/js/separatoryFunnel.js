(() => {
  const panel = document.getElementById('measured-glassware');
  if (!panel) return;

  // PubChem CID 962: water 0.997 g/mL at 25 °C.
  // PubChem CID 8058: n-hexane 0.6606 g/mL at 25 °C and practically insoluble in water.
  const liquids = {
    water: {name: 'Distilled water', density: 0.997},
    hexane: {name: 'n-Hexane', density: 0.6606},
  };
  const initial = () => ({funnel: {}, receiver: {}});
  let state = initial();
  const section = document.createElement('section');
  section.id = 'separatory-exercise';
  section.className = 'separatory-exercise';
  section.hidden = true;
  section.innerHTML = `
    <h3>Separate liquid layers</h3>
    <p>Choose a liquid and add its volume to the 100 mL funnel.</p>
    <form id="separatory-add">
      <label>Liquid<select name="liquid"><option value="water">Distilled water</option><option value="hexane">n-Hexane</option></select></label>
      <label>Volume (mL)<input name="volume" type="number" min="1" max="100" step="1" value="20" required></label>
      <button type="submit">Add liquid</button>
    </form>
    <div class="separatory-vessels" aria-label="Funnel and receiving beaker">
      <div class="separatory-funnel" role="img" aria-label="Empty separatory funnel"><span class="separatory-upper"></span><span class="separatory-lower"></span></div>
      <div class="separatory-receiver" role="img" aria-label="Empty receiving beaker"><span></span></div>
    </div>
    <p id="separatory-state" role="status" aria-live="polite"></p>
    <button type="button" id="separatory-drain" disabled>Drain lower layer to beaker</button>
    <button type="button" id="separatory-reset" class="separatory-reset">Reset separation</button>
    <p class="separatory-note">Ideal water and n-hexane handling lesson at 25 °C. Small mutual solubility, emulsions, and losses are not modeled. n-Hexane is flammable and harmful. Use this virtual aid for learning, never as a substitute for supervision. <a href="https://pubchem.ncbi.nlm.nih.gov/compound/962" target="_blank" rel="noopener noreferrer">Water data</a> · <a href="https://pubchem.ncbi.nlm.nih.gov/compound/8058" target="_blank" rel="noopener noreferrer">n-Hexane data</a></p>`;
  panel.after(section);
  const form = section.querySelector('#separatory-add');
  const status = section.querySelector('#separatory-state');
  const drain = section.querySelector('#separatory-drain');
  const funnel = section.querySelector('.separatory-funnel');
  const receiver = section.querySelector('.separatory-receiver');
  const upper = section.querySelector('.separatory-upper');
  const lower = section.querySelector('.separatory-lower');
  const receiverFill = receiver.querySelector('span');

  function addLiquid(current, id, amount) {
    if (!Object.hasOwn(liquids, id) || !Number.isInteger(amount) || amount < 1 || amount > 100) throw Error('Choose 1 to 100 mL of a listed liquid.');
    const total = Object.values(current.funnel).reduce((sum, value) => sum + value, 0);
    if (total + amount > 100) throw Error('The 100 mL funnel is full.');
    if (current.receiver[id]) throw Error('Reset before starting another separation.');
    return {...current, funnel: {...current.funnel, [id]: (current.funnel[id] || 0) + amount}};
  }

  function drainLower(current) {
    const ids = Object.keys(current.funnel).filter((id) => current.funnel[id] > 0);
    if (ids.length !== 2 || ids.some((id) => !Object.hasOwn(liquids, id))) throw Error('Add both immiscible liquids before draining.');
    if (Object.keys(current.receiver).length) throw Error('The lower layer has already been drained.');
    const bottom = ids.sort((a, b) => liquids[b].density - liquids[a].density)[0];
    return {funnel: Object.fromEntries(ids.filter((id) => id !== bottom).map((id) => [id, current.funnel[id]])),
      receiver: {[bottom]: current.funnel[bottom]}};
  }

  function render(message) {
    const water = state.funnel.water || 0;
    const hexane = state.funnel.hexane || 0;
    const received = state.receiver.water || 0;
    const layered = water > 0 && hexane > 0;
    lower.style.height = `${water}%`;
    upper.style.height = `${hexane}%`;
    upper.style.bottom = `${water}%`;
    receiverFill.style.height = `${received / 2.5}%`;
    funnel.classList.toggle('has-two-layers', layered);
    funnel.setAttribute('aria-label', layered
      ? `Separatory funnel: ${hexane} mL n-hexane above ${water} mL water`
      : `${water || hexane ? `${water || hexane} mL ${water ? 'water' : 'n-hexane'}` : 'Empty'} in separatory funnel`);
    receiver.setAttribute('aria-label', received ? `Receiving beaker: ${received} mL water` : 'Empty receiving beaker');
    drain.disabled = !layered || received > 0;
    status.textContent = message || (layered
      ? `Upper: n-hexane ${hexane} mL. Lower: water ${water} mL. Beaker: empty.`
      : received
        ? `Beaker: water ${received} mL. Funnel: n-hexane ${hexane} mL.`
        : water || hexane ? `Funnel: ${water ? 'water' : 'n-hexane'} ${water || hexane} mL. Add the other liquid.` : 'Funnel and beaker are empty.');
    const mixture = document.getElementById('current-mixture');
    if (!section.hidden && mixture) mixture.textContent = layered ? `Separatory Funnel · water ${water} mL below n-hexane ${hexane} mL`
      : received ? `Separatory Funnel · n-hexane ${hexane} mL; beaker · water ${received} mL`
        : `Separatory Funnel · ${water || hexane ? `${water ? 'water' : 'n-hexane'} ${water || hexane} mL` : 'empty'}`;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    try {
      const values = new FormData(form);
      state = addLiquid(state, values.get('liquid'), Number(values.get('volume')));
      render();
    } catch (error) { render(error.message); }
  });
  drain.addEventListener('click', () => {
    try { state = drainLower(state); render(); }
    catch (error) { render(error.message); }
  });
  section.querySelector('#separatory-reset').addEventListener('click', () => { state = initial(); render(); });
  window.addEventListener('omnilab:glassware-selected', (event) => {
    const selected = event.detail.type === 'Separatory Funnel';
    section.hidden = !selected;
    if (selected) {
      panel.hidden = true;
      render();
    }
  });
  window.omnilabLayerModel = {addLiquid, drainLower};
  render();
})();
