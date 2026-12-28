import test from 'node:test';
import assert from 'node:assert/strict';
import { openingData } from '../product/index.ts';
import { sample } from '../product/sample.mjs';
import { openingSample } from './openingSample.mjs';

test('демо вступления подсвечивает корпуса по входам и не меняет архив', () => {
  const archive = openingData(sample());
  const demo = openingSample();
  assert.deepEqual(openingData(demo), { year: 2026, visited: [3, 17, 20] });
  demo.facts = demo.facts.filter((f) => f.kind !== 'edge' || f.direction !== 'in');
  assert.deepEqual(openingData(demo).visited, []);
  assert.deepEqual(openingData(sample()), archive);
});
