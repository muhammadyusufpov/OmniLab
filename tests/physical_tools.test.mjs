import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {calculate} = require('../static/js/physicalToolsModel.js');

test('dish uses the bounded water phase balance', () => {
  const input = {mass: 2, energy: 2256};
  const dish = calculate('Evaporating Dish', input);
  assert.match(dish.result, /1 g evaporated; 1 g liquid remains/);
  assert.equal(dish.fraction, 0.5);
  assert.deepEqual(dish.chart.at(-1), {heatJ: 2256, changedG: 1});
  assert.equal(dish.remainingG, 1);
  assert.equal(dish.modelSeconds, 11.28);
  assert.equal(dish.visualMs, 1128);
  assert.match(dish.detail, /100 °C/);
  const gentle = calculate('Evaporating Dish', input, {heatFactor: 0.5});
  const strong = calculate('Evaporating Dish', input, {heatFactor: 1.5});
  assert.ok(gentle.modelSeconds > dish.modelSeconds);
  assert.ok(strong.modelSeconds < dish.modelSeconds);
  assert.match(calculate('Evaporating Dish', input, {heatFactor: 0}).error, /Turn on the burner/);
  assert.match(calculate('Evaporating Dish', {mass: 1, energy: 2257}).error, /stops after 2256 J/);
});

test('condenser rejects cold inputs and cannot collect more than generated vapor', () => {
  assert.match(calculate('Condenser', {energy: 2256}).error, /No heated water vapor/);
  const first = calculate('Condenser', {energy: 2256}, {availableG: 2, collectedG: 0});
  assert.equal(first.changedG, 1);
  assert.equal(first.remainingG, 1);
  assert.equal(first.collectedG, 1);
  assert.equal(first.modelSeconds, 11.28);
  assert.match(first.result, /1 g liquid in receiver; 1 g vapor remains/);
  const second = calculate('Condenser', {energy: 2256}, {availableG: 1, collectedG: 1});
  assert.match(second.result, /2 g liquid in receiver; 0 g vapor remains/);
  assert.match(calculate('Condenser', {energy: 2257}, {availableG: 1, collectedG: 1}).error, /Only 1 g/);
});

test('crucible needs sustained high heat and retains solid oxide after cooling', () => {
  assert.match(calculate('Crucible', {temperature: 200, seconds: 120}).error, /high heat/);
  assert.match(calculate('Crucible', {temperature: 500, seconds: 60}).error, /120 s/);
  const heated = calculate('Crucible', {temperature: 500, seconds: 120});
  assert.match(heated.result, /cool the crucible.*black copper\(II\) oxide surface residue/);
  assert.equal(heated.phase, 'solid');
  assert.match(heated.detail, /extent of oxidation and final mass are not calculated/);
});

test('gas jar takes the limiting reagent and includes water vapor pressure', () => {
  const zincLimited = calculate('Gas Collection Jar', {zinc: 0.2, acidMl: 20, acidM: 0.5});
  const acidLimited = calculate('Gas Collection Jar', {zinc: 0.5, acidMl: 10, acidM: 0.1});
  assert.match(zincLimited.result, /77\.3 mL H₂ collected/);
  assert.match(acidLimited.result, /12\.6 mL H₂ collected/);
  assert.ok(zincLimited.fraction < 1);
  assert.match(calculate('Gas Collection Jar', {zinc: 1, acidMl: 50, acidM: 1}).error, /250 mL/);
});

test('unsupported tools, missing fields, and out-of-range values never give results', () => {
  assert.ok(calculate('Distillation Flask', {mass: 2, energy: 2256}).error);
  assert.ok(calculate('Evaporating Dish', {mass: 2, energy: ''}).error);
  assert.ok(calculate('Condenser', {energy: 1000}, {availableG: 0}).error);
  assert.ok(calculate('Gas Collection Jar', {zinc: 0.2, acidMl: 20, acidM: 2}).error);
});
