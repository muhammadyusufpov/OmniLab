import assert from 'node:assert/strict';
import test from 'node:test';
import {canConnect, compatibleWith, connectionReason, snapPoints} from '../static/js/apparatus/compatibility.js';
import {attachToStand, standCanDrain, standSelectionPatch, standTransferStep} from '../static/js/apparatus/stand.js';

const heatSafe = [
    'Erlenmeyer Flask', 'Laboratory Beaker', 'Round Bottom Flask',
    'Florence Flask', 'Distillation Flask', 'Evaporating Dish', 'Crucible'
];
const clampSafe = [
    'Round Bottom Flask', 'Florence Flask', 'Distillation Flask',
    'Erlenmeyer Flask', 'Graduated Test Tube', 'Separatory Funnel',
    'Dropping Funnel', 'Condenser', 'Filter funnel', 'Burette'
];
const baseSafe = ['Laboratory Beaker', 'Erlenmeyer Flask', 'Bunsen Burner'];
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
    assert.deepEqual(snapPoints['Clamp stand'], ['base_slot', 'clamp_slot']);
    assert.deepEqual(compatibleWith.heat_zone, heatSafe);
    assert.deepEqual(compatibleWith.base_slot, baseSafe);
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

test('two stand slots retain separate samples and align a funnel above a receiver', () => {
    const state = {standActive: false, standBaseType: null, standClampType: null,
        standHeight: 200, apparatusSelected: true, currentVessel: 'beaker', glasswareType: null,
        selectedChemicals: ['H2O'], currentLiquidVol: 42, targetLiquidVol: 42, liquidColor: '#3399ff'};
    Object.assign(state, attachToStand(state, 'Laboratory Beaker').patch);
    assert.equal(state.standBaseType, 'Laboratory Beaker');
    Object.assign(state, standSelectionPatch(state, 'Filter funnel'));
    assert.equal(state.standBaseSample.volume, 42);
    state.glasswareType = 'Filter funnel';
    state.selectedChemicals = ['H2O'];
    state.currentLiquidVol = 28;
    state.targetLiquidVol = 28;
    Object.assign(state, attachToStand(state, 'Filter funnel').patch);
    assert.equal(state.standClampType, 'Filter funnel');
    assert.equal(standCanDrain(state), true);
    state.standValveOpen = true;
    const transfer = standTransferStep(state, 1);
    assert.equal(transfer.standClampSample.volume, 0);
    assert.equal(transfer.standBaseSample.volume, 70);
    assert.deepEqual(transfer.standBaseSample.chemicals, ['H2O']);
    state.standHeight = 180;
    assert.equal(standCanDrain(state), false);
    assert.deepEqual(standTransferStep(state, 1), {});
    assert.equal(canConnect('clamp_slot', 'Watch glass'), false);
});
