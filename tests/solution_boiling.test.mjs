import assert from 'node:assert/strict';
import test from 'node:test';

const { advanceWaterHeating, burnerHeatFactor, getHeatingSample, getCondenserSupply } = await import('../static/js/physics/waterHeating.js');

function sample(chemicals, burnerActive = true) {
    return {
        selectedChemicals: chemicals, currentVessel: 'beaker', glasswareType: null,
        currentLiquidVol: 100, burnerActive, waterTemperatureC: 25,
        waterVaporizedFraction: 0, waterCondensateG: 0, waterBoilIntensity: 0,
    };
}

test('only bounded water-based samples receive a heating model', () => {
    assert.equal(getHeatingSample(sample(['H2O'])).boilingPointC, 100);
    assert.ok(getHeatingSample(sample(['H2O', 'NaCl'])).boilingPointC
        > getHeatingSample(sample(['H2O', 'C12H22O11'])).boilingPointC);
    assert.equal(getHeatingSample(sample(['H2O', 'HCl'])), null);
    assert.equal(getHeatingSample({...sample(['H2O']), glasswareType: 'Test Tube'}), null);
});

test('gas and collar change heat input; off or detaching causes gradual cooling', () => {
    const base = {...sample(['H2O']), burnerAttached: true, burnerGasLevel: 'medium', burnerAirSetting: 'half'};
    const gentle = {...base, burnerGasLevel: 'low', burnerAirSetting: 'closed'};
    const strong = {...base, burnerGasLevel: 'high', burnerAirSetting: 'open'};
    assert.ok(burnerHeatFactor(gentle) < burnerHeatFactor(base));
    assert.ok(burnerHeatFactor(strong) > burnerHeatFactor(base));
    assert.ok(advanceWaterHeating(strong, 1).waterTemperatureC > advanceWaterHeating(gentle, 1).waterTemperatureC);
    const hot = {...strong, waterTemperatureC: 80};
    for (const state of [{...hot, burnerActive: false}, {...hot, burnerAttached: false}]) {
        const next = advanceWaterHeating(state, 1);
        assert.ok(next.waterTemperatureC < 80 && next.waterTemperatureC > 25);
    }
});

test('water heating recognizes the seven supported vessels only', () => {
    for (const glasswareType of ['Laboratory Beaker', 'Erlenmeyer Flask', 'Round Bottom Flask',
        'Florence Flask', 'Distillation Flask', 'Evaporating Dish', 'Crucible']) {
        assert.ok(getHeatingSample({...sample(['H2O']), glasswareType}), glasswareType);
    }
    assert.equal(getHeatingSample({...sample(['H2O']), glasswareType: 'Sample Vial'}), null);
});

test('only vapor from heated pure water reaches the condenser', () => {
    let state = sample(['H2O']);
    assert.equal(getCondenserSupply({...state, glasswareType: 'Condenser'}), 0);
    for (let step = 0; step < 1000 && state.waterVaporizedFraction < 0.02; step++) {
        state = {...state, ...advanceWaterHeating(state, 0.05)};
    }
    assert.ok(state.waterVaporizedFraction > 0);
    state = {...state, glasswareType: 'Condenser', burnerActive: false};
    const supply = getCondenserSupply(state);
    state = {...state, ...advanceWaterHeating(state, 0.05)};
    assert.equal(getCondenserSupply(state), supply);
    state = {...state, waterCondensateG: 1};
    assert.equal(getCondenserSupply(state), Math.max(0, supply - 1));
    assert.equal(getCondenserSupply({...state, selectedChemicals: ['H2O', 'NaCl']}), 0);
});

test('solution heats, boils, loses bounded water, then cools without restoring it', () => {
    let state = sample(['H2O', 'NaCl']);
    for (let step = 0; step < 250; step++) {
        state = {...state, ...advanceWaterHeating(state, 0.05)};
    }
    assert.ok(state.waterTemperatureC > 80);
    for (let step = 0; step < 1000 && state.waterVaporizedFraction < 0.05; step++) {
        state = {...state, ...advanceWaterHeating(state, 0.05)};
    }
    assert.ok(state.waterVaporizedFraction > 0);
    assert.ok(state.waterBoilIntensity > 0);
    const hot = state.waterTemperatureC;
    const lost = state.waterVaporizedFraction;
    state.burnerActive = false;
    state = {...state, ...advanceWaterHeating(state, 0.05)};
    assert.ok(state.waterTemperatureC < hot);
    assert.ok(state.waterTemperatureC > 25);
    assert.equal(state.waterVaporizedFraction, lost);
    assert.ok(state.waterBoilIntensity > 0);
    state.burnerActive = true;
    for (let step = 0; step < 1000; step++) {
        state = {...state, ...advanceWaterHeating(state, 0.05)};
    }
    assert.equal(state.waterVaporizedFraction, 0.2);
});
