import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {calculate} = require('../static/js/physicalToolsModel.js');

test('dish and condenser use the same water phase balance in opposite directions', () => {
  const input = {mass: 2, energy: 2256};
  const dish = calculate('Evaporating Dish', input);
  const condenser = calculate('Condenser', input);
  assert.match(dish.result, /1 g evaporated; 1 g liquid remains/);
  assert.match(condenser.result, /1 g liquid collected; 1 g vapor remains/);
  assert.equal(dish.fraction, 0.5);
  assert.equal(condenser.fraction, 0.5);
  assert.deepEqual(dish.chart.at(-1), {heatJ: 2256, changedG: 1});
  assert.deepEqual(condenser.chart, dish.chart);
  assert.match(dish.detail, /100 °C/);
  assert.match(calculate('Evaporating Dish', {mass: 1, energy: 2257}).error, /stops after 2256 J/);
  assert.match(calculate('Condenser', {mass: 1, energy: 2257}).error, /stops after 2256 J/);
});

test('crucible heat follows copper heat capacity and rejects model overrun', () => {
  assert.match(calculate('Crucible', {mass: 5, energy: 50}).result, /45\.8 °C/);
  assert.match(calculate('Crucible', {mass: 1, energy: 100}).error, /200 °C/);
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
  assert.ok(calculate('Condenser', {mass: 4, energy: 1000}).error);
  assert.ok(calculate('Gas Collection Jar', {zinc: 0.2, acidMl: 20, acidM: 2}).error);
});
