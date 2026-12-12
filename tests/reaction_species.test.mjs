import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { NEUTRALIZATION_EQUATION, renderReactionSpecies } = await import(
    '../static/js/interactions/reactionSpecies.js'
);

function atoms(side) {
    const counts = {};
    for (const compound of side.split(' + ')) {
        const formula = compound.replace(/\([^)]*\)$/, '');
        for (const [, element, number] of formula.matchAll(/([A-Z][a-z]?)(\d*)/g)) {
            counts[element] = (counts[element] || 0) + Number(number || 1);
        }
    }
    return counts;
}

test('the molecular view matches the supported, balanced neutralization equation', () => {
    const matrix = readFileSync(new URL('../omnilab/reactions.py', import.meta.url), 'utf8');
    assert.ok(matrix.includes(NEUTRALIZATION_EQUATION));
    const [left, right] = NEUTRALIZATION_EQUATION.split(' -> ');
    assert.deepEqual(atoms(left), atoms(right));
    assert.deepEqual(atoms(left), { H: 2, Cl: 1, Na: 1, O: 1 });
});

test('only the sourced equation gets the ion and water view', () => {
    globalThis.document = {
        createElement: () => ({ setAttribute() {}, innerHTML: '' })
    };
    assert.equal(renderReactionSpecies('2H2(g) + O2(g) -> 2H2O(l)'), null);
    const section = renderReactionSpecies(NEUTRALIZATION_EQUATION);
    assert.match(section.innerHTML, /H⁺.*Cl⁻/s);
    assert.match(section.innerHTML, /Na⁺.*OH⁻/s);
    assert.match(section.innerHTML, /Water molecule: two hydrogen atoms bonded to one oxygen atom/);
    assert.match(section.innerHTML, /Each side: H × 2 · O × 1 · Na × 1 · Cl × 1/);
});
