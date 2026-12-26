import assert from 'node:assert/strict';
import test from 'node:test';
import {canConnect, compatibleWith, connectionReason, snapPoints} from '../static/js/apparatus/compatibility.js';

const heatSafe = [
    'Erlenmeyer Flask', 'Laboratory Beaker', 'Round Bottom Flask',
    'Florence Flask', 'Distillation Flask', 'Evaporating Dish', 'Crucible'
];
const clampSafe = [
    'Round Bottom Flask', 'Florence Flask', 'Distillation Flask',
    'Erlenmeyer Flask', 'Graduated Test Tube', 'Separatory Funnel',
    'Dropping Funnel', 'Condenser', 'Filter funnel'
];
const noBurner = [
    'Volumetric Flask', 'Graduated Cylinder', 'Reagent Bottle', 'Sample Vial',
    'Gas Collection Jar', 'Desiccator', 'Petri Dish', 'Watch glass', 'Mortar and Pestle'
];
const noClamp = [
    'Bunsen Burner', 'Watch glass', 'Pipette', 'Glass stirring rod',
    'Mortar and Pestle', 'Reagent Bottle', 'Evaporating Dish', 'Crucible',
    'Petri Dish', 'Sample Vial', 'Desiccator', 'Graduated Cylinder', 'Laboratory Beaker'
];

test('burner and stand expose only the requested physical connection points', () => {
    assert.deepEqual(snapPoints['Bunsen Burner'], ['heat_zone']);
    assert.deepEqual(snapPoints['Clamp stand'], ['clamp_slot']);
    assert.deepEqual(compatibleWith.heat_zone, heatSafe);
    assert.deepEqual(compatibleWith.clamp_slot, clampSafe);
});

test('every named incompatible tool is refused with an explanation', () => {
    for (const tool of noBurner) {
        assert.equal(canConnect('heat_zone', tool), false, tool);
        assert.match(connectionReason('heat_zone', tool), /\S.*\./, tool);
    }
    for (const tool of noClamp) {
        assert.equal(canConnect('clamp_slot', tool), false, tool);
        assert.match(connectionReason('clamp_slot', tool), /\S.*\./, tool);
    }
    assert.equal(canConnect('heat_zone', null), false);
    assert.equal(canConnect('clamp_slot', null), false);
});
