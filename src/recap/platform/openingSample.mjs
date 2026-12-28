import { sample } from '../product/sample.mjs';

export function openingSample() {
  const snapshot = sample();
  // Only the opening demo has additional entrances. Leave the archive fixture intact.
  const entrances = snapshot.facts.filter((f) => f.kind === 'edge' && f.direction === 'in');
  for (const [i, building] of ['17', '20'].entries()) {
    const edge = entrances[i];
    edge.location = { building, gate: '1' };
    edge.point = { building: 'demo-' + building, gate: 'demo-' + building + '-1' };
  }
  return snapshot;
}
