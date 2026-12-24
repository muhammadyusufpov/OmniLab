import assert from 'node:assert/strict';
import test from 'node:test';
import {addChemical, emptyWorkbench, fromLegacy, heat, measure, parseWorkbench, transfer}
    from '../static/js/workbench/state.js';
import {SCENE_LAYERS, sceneFromWorkbench} from '../static/js/workbench/scene.js';
import {readFileSync} from 'node:fs';
import {nearestStation, pourFraction} from '../static/js/workbench/interactionPhysics.js';
import {addChemicalToVessel, addSelectedChemical, clearWorkbenchEquipment, getAnalysisChemicalIds, getWorkbench,
    selectWorkbenchItem, setWorkbenchCatalog, syncLegacy, syncLessonState,
    selectWorkbenchVessel, syncVesselContents} from '../static/js/workbench/bridge.js';

const catalog = new Map([
    ['H2O', {id: 'H2O', formula: 'H2O', physical_state: 'liquid'}],
    ['NaCl', {id: 'NaCl', formula: 'NaCl', physical_state: 'solid'}]
]);

test('legacy selections become unknown amounts, not invented measurements', () => {
    const model = fromLegacy(['H2O'], 'flask', catalog);
    assert.equal(model.version, 2);
    assert.equal(model.vessels[0].contents[0].formula, 'H2O');
    assert.deepEqual(model.vessels[0].contents[0].moles,
        {value: null, unit: 'mol', evidence: 'unknown'});
    assert.equal(model.vessels[0].volume.value, null);
    assert.deepEqual(parseWorkbench(model, catalog), model);
});

test('transfer conserves measured volume and refuses unknown source volume', () => {
    const original = emptyWorkbench();
    original.vessels.push({...emptyWorkbench('beaker').vessels[0], id: 'secondary'});
    assert.equal(transfer(original, 'primary', 'secondary', 5).supported, false);
    const filled = addChemical(original, 'primary', 'H2O', catalog).state;
    const source = measure(filled, 'primary', 'volume', 20).state;
    const measured = measure(source, 'secondary', 'volume', 0).state;
    const moved = transfer(measured, 'primary', 'secondary', 5);
    assert.equal(moved.supported, true);
    assert.equal(moved.state.vessels[0].volume.value, 15);
    assert.equal(moved.state.vessels[1].volume.value, 5);
    assert.equal(moved.state.vessels[1].contents[0].chemicalId, 'H2O');
    assert.equal(measured.vessels[0].volume.value, 20);
});

test('adding a chemical invalidates measurements of the old setup', () => {
    let state = emptyWorkbench();
    state = measure(state, 'primary', 'volume', 20).state;
    state = measure(state, 'primary', 'temperature', 25).state;
    state = measure(state, 'primary', 'ph', 7).state;
    const added = addChemical(state, 'primary', 'H2O', catalog);
    assert.equal(added.supported, true);
    assert.deepEqual(['volume', 'temperature', 'ph'].map(field => added.state.vessels[0][field].value),
        [null, null, null]);
    assert.equal(state.vessels[0].volume.value, 20);
});

test('measured moles split with volume and recombine without creating matter', () => {
    const initial = emptyWorkbench();
    initial.vessels.push({...emptyWorkbench('beaker').vessels[0], id: 'secondary'});
    initial.vessels[0].volume = {value: 20, unit: 'mL', evidence: 'measured'};
    initial.vessels[1].volume = {value: 0, unit: 'mL', evidence: 'measured'};
    initial.vessels[0].contents = [{chemicalId: 'NaCl', formula: 'NaCl', phase: 'aqueous',
        moles: {value: 2, unit: 'mol', evidence: 'measured'}}];
    const half = transfer(initial, 'primary', 'secondary', 10);
    assert.equal(half.supported, true);
    assert.equal(half.state.vessels[0].contents[0].moles.value, 1);
    assert.equal(half.state.vessels[1].contents[0].moles.value, 1);
    const back = transfer(half.state, 'secondary', 'primary', 10);
    assert.equal(back.supported, true);
    assert.equal(back.state.vessels[0].contents[0].moles.value, 2);
    assert.equal(back.state.vessels[1].contents.length, 0);
    assert.equal(pourFraction(10, 11), null);
    initial.vessels[0].contents[0].phase = 'solid';
    assert.equal(transfer(initial, 'primary', 'secondary', 10).supported, false);
});

test('pouring clears readings that no longer describe either vessel', () => {
    const initial = emptyWorkbench();
    initial.vessels.push({...emptyWorkbench('beaker').vessels[0], id: 'secondary'});
    initial.vessels[0].volume = {value: 20, unit: 'mL', evidence: 'measured'};
    initial.vessels[1].volume = {value: 0, unit: 'mL', evidence: 'measured'};
    initial.vessels[0].temperature = {value: 25, unit: '°C', evidence: 'measured'};
    initial.vessels[1].ph = {value: 7, unit: 'pH', evidence: 'measured'};
    initial.vessels[0].contents = [{chemicalId: 'H2O', formula: 'H2O', phase: 'liquid',
        moles: {value: null, unit: 'mol', evidence: 'unknown'}}];
    const result = transfer(initial, 'primary', 'secondary', 5);
    assert.equal(result.supported, true);
    assert.equal(result.state.vessels[0].temperature.value, null);
    assert.equal(result.state.vessels[1].ph.value, null);
    assert.equal(initial.vessels[0].temperature.value, 25);
    initial.vessels[1].contents = [{chemicalId: 'NaCl', formula: 'NaCl', phase: 'solid',
        moles: {value: null, unit: 'mol', evidence: 'unknown'}}];
    assert.equal(transfer(initial, 'primary', 'secondary', 5).supported, false);
});

test('equipment snaps only to compatible nearby stations', () => {
    const stations = [
        {id: 'heater', point: {x: 0, y: 0}, accepts: ['beaker', 'flask']},
        {id: 'rack', point: {x: 100, y: 0}, accepts: ['tube']}
    ];
    assert.equal(nearestStation({x: 12, y: 2}, 'beaker', stations)?.id, 'heater');
    assert.equal(nearestStation({x: 12, y: 2}, 'tube', stations), null);
    assert.equal(nearestStation({x: 102, y: 3}, 'tube', stations)?.id, 'rack');
});

test('unsupported heating keeps temperatures unknown', () => {
    const initial = emptyWorkbench();
    const result = heat(initial, 'primary');
    assert.equal(result.supported, false);
    assert.deepEqual(result.state, initial);
    assert.equal(result.state.vessels[0].temperature.value, null);
});

test('invalid saved facts and measurements are rejected', () => {
    const initial = emptyWorkbench();
    assert.equal(measure(initial, 'primary', 'ph', 16).supported, false);
    assert.equal(measure(initial, 'primary', 'temperature', -274).supported, false);
    const cold = measure(initial, 'primary', 'temperature', -10);
    assert.equal(cold.supported, true);
    assert.deepEqual(parseWorkbench(cold.state, catalog), cold.state);
    assert.equal(parseWorkbench({...initial, vessels: [{...initial.vessels[0],
        contents: [{chemicalId: 'fake', formula: null, phase: null,
            moles: {value: null, unit: 'mol', evidence: 'unknown'}}]}]}, catalog), null);
});

test('scene uses model identity but keeps visual fill distinct from milliliters', () => {
    const model = fromLegacy(['H2O'], 'flask', catalog);
    const scene = sceneFromWorkbench(model, {
        currentVessel: 'beaker', selectedChemicals: ['NaCl'],
        currentLiquidVol: 60, liquidColor: '#2b9ed8'
    });
    assert.deepEqual(scene.chemicalIds, ['H2O']);
    assert.equal(scene.vesselKind, 'flask');
    assert.equal(scene.visualFill, 60);
    assert.equal(model.vessels[0].volume.value, null);
    assert.deepEqual(scene.layers, SCENE_LAYERS);
});

test('lesson state survives snapshots and older version two snapshots still load', () => {
    const model = emptyWorkbench();
    model.lessons['measuredGlassware:v1'] = '{"step":2}';
    assert.deepEqual(parseWorkbench(model, catalog)?.lessons, model.lessons);
    const oldModel = {...model};
    delete oldModel.lessons;
    assert.deepEqual(parseWorkbench(oldModel, catalog)?.lessons, {});
    assert.equal(parseWorkbench({...model, lessons: {'unknown': 'data'}}, catalog), null);
});

test('equipment selection replaces one category while keeping independent tools', () => {
    globalThis.window = {};
    setWorkbenchCatalog([...catalog.values()], [], 'flask');
    assert.equal(selectWorkbenchItem('common:opt-flask'), true);
    assert.equal(selectWorkbenchItem('common:opt-burner'), true);
    assert.equal(selectWorkbenchItem('common:opt-beaker'), true);
    assert.deepEqual(getWorkbench().equipment, ['common:opt-burner', 'common:opt-beaker']);
    assert.equal(selectWorkbenchItem('measurement:thermometer'), true);
    assert.equal(selectWorkbenchItem('measurement:balance'), true);
    assert.deepEqual(getWorkbench().equipment, ['common:opt-burner', 'common:opt-beaker',
        'measurement:balance']);
    assert.equal(selectWorkbenchItem('fake:tool'), false);
    clearWorkbenchEquipment();
    assert.deepEqual(getWorkbench().equipment, []);
});

test('all catalog chemicals enter the selected workbench vessel with unknown amounts', () => {
    globalThis.window = {};
    const records = JSON.parse(readFileSync(new URL('../static/js/chemical-inventory.json', import.meta.url)));
    assert.equal(records.length, 46);
    setWorkbenchCatalog(records, [], 'flask');
    for (const record of records) {
        assert.equal(addSelectedChemical(record.id)?.supported, true, record.id);
    }
    const vessel = getWorkbench().vessels[0];
    assert.deepEqual(vessel.contents.map(content => content.chemicalId), records.map(record => record.id));
    assert.ok(vessel.contents.every(content => content.moles.value === null));
    assert.equal(addSelectedChemical(records[0].id)?.supported, true);
    assert.equal(getWorkbench().vessels[0].contents.length, 46);
    assert.equal(addSelectedChemical('missing')?.supported, false);
});

test('chemical placement follows the active glassware kind', () => {
    globalThis.window = {};
    setWorkbenchCatalog([{id: 'H2O', formula: 'H2O', physical_state: 'liquid'}], [], 'flask');
    syncLegacy({glasswareType: 'beaker'});
    assert.equal(addSelectedChemical('H2O')?.supported, true);
    assert.equal(getWorkbench().vessels[0].kind, 'beaker');
    assert.equal(getWorkbench().vessels[0].contents[0].chemicalId, 'H2O');
});

test('legacy vessel changes clear measurements tied to old contents', () => {
    let model = fromLegacy(['H2O'], 'flask', catalog);
    model = measure(model, 'primary', 'volume', 20).state;
    model = measure(model, 'primary', 'ph', 7).state;
    globalThis.window = {omnilabInitialWorkbench: model};
    setWorkbenchCatalog([...catalog.values()], ['H2O'], 'flask');
    syncLegacy({selectedChemicals: []});
    assert.equal(getWorkbench().vessels[0].volume.value, null);
    assert.equal(getWorkbench().vessels[0].ph.value, null);
    syncVesselContents(['H2O'], [], false);
    assert.equal(getWorkbench().vessels[0].volume.value, null);
});

test('reaction analysis reads vessel A without mixing chemicals in vessel B', () => {
    globalThis.window = {};
    setWorkbenchCatalog([
        {id: 'Na', formula: 'Na', physical_state: 'solid'},
        {id: 'Cl2', formula: 'Cl2', physical_state: 'gas'},
        {id: 'H2O', formula: 'H2O', physical_state: 'liquid'}
    ], ['Na'], 'flask');
    syncVesselContents(['Na', 'Cl2'], ['H2O'], true);
    assert.deepEqual(getAnalysisChemicalIds(), ['Na', 'Cl2']);
    syncVesselContents(['Na'], ['Cl2'], true);
    assert.deepEqual(getAnalysisChemicalIds(), ['Na']);
    syncVesselContents([], ['Na', 'Cl2'], true);
    assert.deepEqual(getAnalysisChemicalIds(), []);
});

test('vessel B selection survives legacy Canvas updates and saved content sync', () => {
    globalThis.window = {};
    setWorkbenchCatalog([...catalog.values()], [], 'flask');
    syncVesselContents([], [], true);
    assert.equal(selectWorkbenchVessel('secondary')?.supported, true);
    assert.equal(addChemicalToVessel('secondary', 'NaCl')?.supported, true);
    syncLegacy({selectedChemicals: ['H2O'], currentVessel: 'beaker'});
    syncVesselContents(['H2O'], ['NaCl'], true);
    const model = getWorkbench();
    assert.equal(model.selectedVesselId, 'secondary');
    assert.deepEqual(model.vessels[0].contents.map(item => item.chemicalId), ['H2O']);
    assert.deepEqual(model.vessels[1].contents.map(item => item.chemicalId), ['NaCl']);
    assert.equal(model.vessels[0].kind, 'beaker');
    assert.equal(model.vessels[1].kind, 'beaker');
    assert.equal(selectWorkbenchVessel('primary')?.supported, true);
    assert.equal(addSelectedChemical('NaCl')?.supported, true);
    assert.deepEqual(getWorkbench().vessels[0].contents.map(item => item.chemicalId), ['H2O', 'NaCl']);
    assert.equal(selectWorkbenchVessel('missing')?.supported, false);
});
