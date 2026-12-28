import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Checks the exported file itself: a missing colour layer would turn the whole cast black. */
it('the model file has every character, its moving parts and its colours', () => {
  const file = readFileSync('public/models/cast.glb');
  const gltf = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'));
  const names = gltf.nodes.map((n: { name: string }) => n.name);
  const crew = (id: string) => ['body', 'legL', 'legR', 'head', 'arms', 'mouth', 'frown'].map((p) => `${id}_${p}`);
  expect(names).toEqual(expect.arrayContaining([
    ...crew('juno'), ...crew('mika'), 'mika_tail', 'boss_body', 'boss_fistL', 'boss_fistR', 'boss_hat',
    'guard', 'guard_body', 'guard_head', 'guard_wheel', 'guard_calm', 'guard_wide',
    'ski', 'swan', 'tug', 'speedboat', 'juno', 'mika', 'roller', 'popper', 'boss', 'palm', 'parasol', 'hut',
  ]));
  for (const mesh of gltf.meshes) for (const p of mesh.primitives) expect(p.attributes, mesh.name).toHaveProperty('COLOR_0');
  expect(file.length).toBeLessThan(2_400_000);
});
