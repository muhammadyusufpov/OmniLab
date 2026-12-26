import assert from 'node:assert/strict';
import test from 'node:test';

const calls = [];
const ctx = new Proxy({}, {
    get: (_, name) => name === 'createLinearGradient' || name === 'createRadialGradient'
        ? () => ({ addColorStop() {} })
        : (...args) => { calls.push([name, ...args]); }
});
const selected = new Set();
const cards = ['flask', 'beaker', 'tube', 'cylinder', 'burner'].map(id => ({
    id: `opt-${id}`,
    classList: {
        add: () => selected.add(id),
        remove: () => selected.delete(id),
        toggle: (_name, active) => active ? selected.add(id) : selected.delete(id)
    },
    setAttribute() {}
}));
const tools = ['clamp', 'watch-glass', 'filter', 'stir'].map(id => ({
    id: `tool-${id}`,
    classList: {
        add: () => selected.add(id),
        remove: () => selected.delete(id)
    },
    setAttribute() {},
    addEventListener(_event, callback) { this.click = () => callback({ stopPropagation() {} }); }
}));
const burnerButtons = ['burner-power', 'burner-gas', 'burner-air'].map(id => ({
    id, textContent: '', style: { setProperty() {} },
    setAttribute() {},
    addEventListener(event, callback) { if (event === 'click') this.click = () => callback({shiftKey: false}); }
}));
const burnerControls = {id: 'burner-controls', hidden: true, style: {}};
const burnerReadout = {id: 'burner-readout', textContent: ''};
const burnerStatus = {id: 'burner-status', textContent: ''};
const canvas = {
    width: 800,
    height: 500,
    dataset: {},
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener(_event, callback) { this.mouseDown = callback; },
    closest: () => workspace
};
const workspace = { classList: { contains: () => false } };
globalThis.window = {
    location: { pathname: '/lab/', search: '?verification=controlled' },
    localStorage: { removeItem() {} },
    matchMedia: () => ({ matches: true }),
    addEventListener() {},
    dispatchEvent() {}
};
globalThis.document = {
    addEventListener() {},
    dispatchEvent() {},
    getElementById: id => id === 'lab-canvas' ? canvas : [...cards, ...tools, ...burnerButtons,
        burnerControls, burnerReadout, burnerStatus].find(card => card.id === id) || null,
    querySelector: () => null,
    querySelectorAll: selector => selector === '.apparatus-option-card[id^="opt-"]' ? cards : [],
    cookie: ''
};

const config = await import('../static/js/configuration/config.js');
const { drawVesselAndFluid } = await import('../static/js/rendering/render.js');
const { selectVessel } = await import('../static/js/userInterface/ui.js');
const { bindApparatusTools } = await import('../static/js/apparatus/apparatus.js');
const { bindBurnerControls, syncBurnerControls } = await import('../static/js/apparatus/burnerControls.js');
const { addChemicalToLab, resetLaboratory, setupCanvasDrag } = await import('../static/js/interactions/interactions.js');
bindApparatusTools();
bindBurnerControls();
setupCanvasDrag();

test('a normal first load draws no apparatus until the student selects one', () => {
    assert.equal(config.getLabState().apparatusSelected, false);
    drawVesselAndFluid();
    assert.deepEqual(calls.map(call => call[0]), ['clearRect']);

    calls.length = 0;
    selectVessel('flask');
    drawVesselAndFluid();
    assert.equal(config.getLabState().apparatusSelected, true);
    assert.ok(calls.some(call => call[0] === 'stroke'));
    assert.ok(selected.has('flask'));
});

test('reset removes the last apparatus and restores the empty work zone', () => {
    resetLaboratory();
    calls.length = 0;
    drawVesselAndFluid();
    assert.equal(config.getLabState().apparatusSelected, false);
    assert.equal(config.getLabState().burnerActive, false);
    assert.equal(selected.size, 0);
    assert.deepEqual(calls.map(call => call[0]), ['clearRect']);
});

test('choosing a chemical first activates its vessel and keeps an explicitly chosen vessel', () => {
    resetLaboratory();
    addChemicalToLab('H2O', '#3399ff');
    assert.equal(config.getLabState().apparatusSelected, true);
    assert.equal(config.getLabState().currentVessel, 'flask');
    assert.deepEqual(config.getLabState().selectedChemicals, ['H2O']);
    calls.length = 0;
    drawVesselAndFluid();
    assert.ok(calls.some(call => call[0] === 'stroke'));

    resetLaboratory();
    selectVessel('beaker');
    addChemicalToLab('H2O', '#3399ff');
    assert.equal(config.getLabState().currentVessel, 'beaker');
    assert.equal(config.getLabState().apparatusSelected, true);
});

test('panel resize holds the vessel while full close centers it', () => {
    config.updateLabState({ vesselOffsetX: 0 });
    canvas.dataset.expandedAnchorWidth = '800';
    canvas.width = 650;
    assert.equal(config.vesselCenterX(), 400);
    workspace.classList.contains = name => name === 'is-analysis-collapsed';
    canvas.width = 1000;
    assert.equal(config.vesselCenterX(), 500);
});

test('burner attaches only to a heat-safe selected vessel and detaches on vessel change', () => {
    resetLaboratory();
    canvas.width = 800;
    workspace.classList.contains = () => false;
    selectVessel('burner');
    assert.equal(config.getLabState().burnerActive, false);
    selectVessel('beaker');
    selectVessel('burner');
    syncBurnerControls();
    assert.equal(config.getLabState().burnerActive, false);
    assert.equal(burnerControls.hidden, false);
    burnerButtons[0].click();
    assert.equal(config.getLabState().burnerActive, true);
    burnerButtons[1].click();
    assert.equal(config.getLabState().burnerGasLevel, 'high');
    burnerButtons[2].click();
    assert.equal(config.getLabState().burnerAirSetting, 'open');
    assert.equal(burnerReadout.textContent, 'GAS 3 · AIR 3');
    assert.ok(selected.has('burner'));
    calls.length = 0;
    drawVesselAndFluid();
    assert.ok(calls.some(call => call[0] === 'ellipse' && call[3] === 61 && call[4] === 10));
    assert.ok(calls.some(call => call[0] === 'quadraticCurveTo'));
    selectVessel('cylinder');
    assert.equal(config.getLabState().burnerActive, false);
    selectVessel('burner');
    assert.equal(config.getLabState().burnerActive, false);
    assert.equal(selected.has('burner'), false);
    selectVessel('flask');
    selectVessel('burner');
    assert.equal(config.getLabState().burnerActive, false);
    burnerButtons[0].click();
    assert.equal(config.getLabState().burnerActive, true);
    resetLaboratory();
    assert.equal(config.getLabState().burnerActive, false);
    assert.equal(tools.some(tool => tool.id === 'tool-tripod'), false);
});

test('adding the watch glass stops a moving stir rod', () => {
    resetLaboratory();
    selectVessel('beaker');
    config.updateLabState({ currentLiquidVol: 40, targetLiquidVol: 40, stirringUntil: performance.now() + 2600 });
    tools[1].click();
    assert.equal(config.getLabState().watchGlassActive, true);
    assert.equal(config.getLabState().stirringUntil, 0);
    tools[3].click();
    assert.equal(config.getLabState().stirringUntil, 0);
    resetLaboratory();
});

test('filter paper cannot be used with a lit burner', () => {
    resetLaboratory();
    selectVessel('beaker');
    selectVessel('burner');
    burnerButtons[0].click();
    assert.equal(config.getLabState().burnerActive, true);
    config.updateLabState({ currentLiquidVol: 40, targetLiquidVol: 40, precipitateColor: '#f5f3ea' });
    tools[2].click();
    assert.equal(config.getLabState().filterProgress, 0);
    selectVessel('burner');
    tools[2].click();
    assert.ok(config.getLabState().filterProgress > 0);
    selectVessel('burner');
    assert.equal(config.getLabState().burnerActive, false);
    resetLaboratory();
});

test('stand refuses a measuring cylinder and holds a tube above a beaker', () => {
    resetLaboratory();
    selectVessel('cylinder');
    tools[0].click();
    assert.equal(config.getLabState().clampActive, false);
    selectVessel('tube');
    tools[0].click();
    assert.equal(config.getLabState().clampActive, true);
    selectVessel('beaker');
    assert.equal(config.getLabState().clampActive, false);
    config.updateLabState({ filterProgress: 0.2 });
    tools[0].click();
    assert.equal(config.getLabState().clampActive, true);
    assert.equal(config.getLabState().standBaseType, 'Laboratory Beaker');
    assert.equal(config.getLabState().standClampType, 'Graduated Test Tube');
    tools[0].click();
    assert.equal(config.getLabState().standBaseType, null);
    assert.equal(config.getLabState().clampActive, true);
    resetLaboratory();
});
