import assert from 'node:assert/strict';
import test from 'node:test';

const { advanceWaterHeating, getHeatingSample } = await import('../static/js/physics/waterHeating.js');

function sample(chemicals, burnerActive = true) {
    return {
        selectedChemicals: chemicals, currentVessel: 'beaker', glasswareType: null,
        currentLiquidVol: 100, burnerActive, waterTemperatureC: 25,
        waterVaporizedFraction: 0, waterBoilIntensity: 0,
    };
}

test('only bounded water-based samples receive a heating model', () => {
    assert.equal(getHeatingSample(sample(['H2O'])).boilingPointC, 100);
    assert.ok(getHeatingSample(sample(['H2O', 'NaCl'])).boilingPointC
        > getHeatingSample(sample(['H2O', 'C12H22O11'])).boilingPointC);
    assert.equal(getHeatingSample(sample(['H2O', 'HCl'])), null);
    assert.equal(getHeatingSample({...sample(['H2O']), glasswareType: 'Test Tube'}), null);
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
