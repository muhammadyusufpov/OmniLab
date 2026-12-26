import test from 'node:test';
import assert from 'node:assert/strict';
import { fillHeightForVolume, graduationY, scale, validPourAmount } from '../static/js/rendering/volumeScale.js';

test('each simulated liquid amount meets its calculated graduation', () => {
    for (const vessel of ['tube', 'beaker']) {
        const s = scale[vessel];
        let previousHeight = 0;
        for (let ml = 1; ml <= s.capacityMl; ml++) {
            const height = fillHeightForVolume(vessel, ml);
            const meniscusY = s.baseY - height;
            const markY = graduationY(ml, s.capacityMl, s.topY, s.bottomY, s.roundedBottomRadius);
            assert.ok(Math.abs(meniscusY - markY) < 1e-9, `${vessel} ${ml} mL`);
            assert.ok(height > previousHeight, `${vessel} rises at ${ml} mL`);
            previousHeight = height;
        }
    }
});

test('whole milliliter pours cannot exceed the vessel capacity', () => {
    assert.equal(validPourAmount('5', 25), 5);
    assert.equal(validPourAmount('1', 1), 1);
    for (const raw of ['', '0', '-1', '1.5', '26', 'abc']) {
        assert.equal(validPourAmount(raw, 25), null);
    }
    assert.equal(validPourAmount('1', 0), null);
});
