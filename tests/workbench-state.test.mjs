import assert from 'node:assert/strict';
import test from 'node:test';
import {addChemical, emptyWorkbench, fromLegacy, heat, measure, parseWorkbench, transfer}
    from '../static/js/workbench/state.js';
import {sceneFromWorkbench} from '../static/js/workbench/scene.js';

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
    const source = measure(original, 'primary', 'volume', 20).state;
    const measured = measure(source, 'secondary', 'volume', 0).state;
    const filled = addChemical(measured, 'primary', 'H2O', catalog).state;
    const moved = transfer(filled, 'primary', 'secondary', 5);
    assert.equal(moved.supported, true);
    assert.equal(moved.state.vessels[0].volume.value, 15);
    assert.equal(moved.state.vessels[1].volume.value, 5);
    assert.equal(moved.state.vessels[1].contents[0].chemicalId, 'H2O');
    assert.equal(filled.vessels[0].volume.value, 20);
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
});
