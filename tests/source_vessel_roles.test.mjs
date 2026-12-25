import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.document = { getElementById: () => null };
globalThis.window = { supportedReactionPairs: [['HCl', 'NaOH']], location: { pathname: '/lab/' } };

const { canAnalyzeInGlassware, canReceiveInGlassware, parseSavedSourceGlassware } =
    await import('../static/js/configuration/config.js');

test('source selection keeps one substance and blocks direct reaction analysis', () => {
    for (const type of ['Reagent Bottle', 'Volumetric Flask']) {
        assert.equal(canReceiveInGlassware(type, [], ['HCl']), true);
        assert.equal(canReceiveInGlassware(type, ['HCl'], ['HCl']), true);
        assert.equal(canReceiveInGlassware(type, ['HCl'], ['NaOH']), false);
        assert.equal(canReceiveInGlassware(type, [], ['HCl', 'NaOH']), false);
        assert.equal(canAnalyzeInGlassware(type, ['HCl', 'NaOH']), false);
        assert.equal(parseSavedSourceGlassware(type), type);
    }
});

test('reaction vessel accepts a supported pair; invalid saved source type is rejected', () => {
    assert.equal(canReceiveInGlassware(null, ['HCl'], ['NaOH']), true);
    assert.equal(canAnalyzeInGlassware(null, ['HCl', 'NaOH']), true);
    assert.equal(canAnalyzeInGlassware(null, ['Cu', 'HCl']), true);
    assert.equal(canAnalyzeInGlassware('Reagent Bottle', ['Cu', 'HCl']), false);
    assert.equal(parseSavedSourceGlassware('Beaker'), null);
    assert.equal(parseSavedSourceGlassware(null), null);
});
