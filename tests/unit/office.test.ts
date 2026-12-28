import { describe, expect, it } from 'vitest';
import { OfficeRun } from '../../src/game/office-run';
import { createOffice, OFFICE, stepOffice, type OfficeWorld } from '../../src/sim/office/office';
import { COLUMNS, doorAt, isSolid, ROWS } from '../../src/sim/office/room';
import { ROOMS } from '../../src/sim/office/rooms';
import { Solver } from '../../src/sim/office/solve';
import type { Input } from '../../src/sim/types';
import { ANSWER_CHARACTERS, ANSWERS, makeWalker } from './office-walk';

const STILL: Input = { moveX: 0, moveZ: 0, dash: false, aim: null };
const HOLD: Input = { ...STILL, dash: true };
const run = (w: OfficeWorld, ticks: number, input: Input = STILL) => { for (let i = 0; i < ticks; i++) stepOffice(w, input); };
const stand = (w: OfficeWorld, at: { x: number; z: number }) => { w.player.x = at.x; w.player.z = at.z; };
const leave = (w: OfficeWorld) => { run(w, OFFICE.hold, HOLD); run(w, 1); };

describe('key office rules', () => {
  it('opens a door only while someone stands on its button', () => {
    const w = createOffice('mika', ROOMS[0]!);
    run(w, 5);
    expect(w.office.open.a).toBe(false);
    stand(w, w.office.room.plates[0]!);
    run(w, 1);
    expect(w.office.open.a).toBe(true);
    expect(w.events.map((e) => e.type)).toEqual(['plateDown', 'doorOpen']);
    stand(w, w.office.room.start);
    run(w, 1);
    expect(w.office.open.a).toBe(false);
  });

  it('never lets the player through a wall or a shut door', () => {
    for (const room of ROOMS) for (let turn = 0; turn < 16; turn++) {
      const w = createOffice('mika', room);
      const angle = (turn / 16) * Math.PI * 2;
      for (let i = 0; i < 400; i++) {
        const bend = angle + Math.sin(i / 40 + turn) * 1.2;
        stepOffice(w, { ...STILL, moveX: Math.sin(bend), moveZ: Math.cos(bend) });
        const square = room.rows[Math.floor(w.player.z + ROWS / 2)]![Math.floor(w.player.x + COLUMNS / 2)]!;
        const door = doorAt(square);
        expect(isSolid(square) || (door !== null && !w.office.open[door]), `${room.name} at ${i}`).toBe(false);
      }
      expect(w.status, room.name).toBe('running');
    }
  });

  it('does not shut a door on the player', () => {
    const w = createOffice('mika', ROOMS[0]!);
    stand(w, w.office.room.plates[0]!);
    run(w, 1);
    stand(w, w.office.room.doors[0]!);
    run(w, 30);
    expect(w.office.open.a).toBe(true);
    expect(w.player.x).toBeCloseTo(w.office.room.doors[0]!.x);
  });

  it('leaves a ghost on the button while the player carries on from the same spot', () => {
    const w = createOffice('juno', ROOMS[0]!);
    const plate = w.office.room.plates[0]!;
    stand(w, plate);
    run(w, OFFICE.hold, HOLD);
    expect(w.status).toBe('running');
    expect(w.ghosts).toHaveLength(1);
    expect(w.player).toMatchObject({ x: plate.x, z: plate.z });
    run(w, 40, { ...STILL, moveX: 1 });
    expect(w.player.x).toBeGreaterThan(plate.x + 3);
    expect(w.ghosts[0]).toMatchObject({ x: plate.x, z: plate.z });
    expect(w.office.open.a).toBe(true);
  });

  it('needs a full hold, and a fresh press for each ghost', () => {
    const w = createOffice('juno', ROOMS[0]!);
    run(w, OFFICE.hold - 1, HOLD);
    run(w, 1);
    expect(w.ghosts).toHaveLength(0);
    run(w, OFFICE.hold * 5, HOLD);
    expect(w.ghosts).toHaveLength(1);
  });

  it('calls the oldest ghost back when a third is left', () => {
    const w = createOffice('juno', ROOMS[0]!);
    stand(w, w.office.room.plates[0]!);
    leave(w);
    const first = w.ghosts[0]!.id;
    stand(w, w.office.room.start);
    leave(w);
    expect(w.office.open.a).toBe(true);
    leave(w);
    expect(w.ghosts).toHaveLength(OFFICE.ghosts);
    expect(w.ghosts.some((g) => g.id === first)).toBe(false);
    expect(w.office.open.a).toBe(false);
  });
});

describe('key office rooms', () => {
  it.each(ROOMS.map((room) => [room.name, room] as const))('%s needs exactly as many ghosts as it says', (_, room) => {
    const solver = new Solver(room);
    expect(solver.ghostsNeeded(solver.start)).toBe(room.ghosts);
  });

  it.each(ANSWER_CHARACTERS)('%s can finish every room with the fewest ghosts', (character) => {
    const office = new OfficeRun();
    office.start(character);
    ANSWERS.forEach((moves, room) => {
      const walk = makeWalker(moves);
      for (let i = 0; i < 60 * 40 && office.world!.status === 'running'; i++) { office.tick(walk(office.world!)); expect(office.stuck).toBe(false); }
      expect(office.world!.status, `${character}, ${ROOMS[room]!.name}`).toBe('won');
      expect(office.world!.office.placed).toBe(ROOMS[room]!.ghosts);
      office.nextRoom();
    });
    expect(office.phase).toBe('won');
  });

  it('in the last room, the order you leave them in matters', () => {
    const solver = new Solver(ROOMS[3]!);
    const [a, first] = [ROOMS[3]!.plates.findIndex((p) => p.colour === 'a'), ROOMS[3]!.plates.findIndex((p) => p.colour === 'c' && p.x < -5)];
    const zone = solver.start.zone;
    expect(solver.ghostsNeeded({ zone, ghosts: [a, first] })).toBe(1);
    expect(solver.ghostsNeeded({ zone, ghosts: [first, a] })).toBeGreaterThan(1);
  });

  it('notices when the player has locked themselves in', () => {
    const office = new OfficeRun();
    office.start('mika', 2);
    const hold = () => { for (let i = 0; i < OFFICE.hold; i++) office.tick(HOLD); office.tick(STILL); };
    stand(office.world!, office.world!.office.room.plates.find((p) => p.colour === 'a')!);
    hold();
    stand(office.world!, office.world!.office.room.plates.find((p) => p.colour === 'b')!);
    hold();
    expect(office.stuck).toBe(false);
    hold();
    expect(office.stuck).toBe(true);
    office.restart();
    expect(office.stuck).toBe(false);
    expect(office.world!.ghosts).toHaveLength(0);
  });

  it('offers a skip after three fresh starts', () => {
    const office = new OfficeRun();
    office.start('mika');
    for (let i = 0; i < 3; i++) { expect(office.canSkip).toBe(false); office.restart(); }
    expect(office.canSkip).toBe(true);
    office.skip();
    expect(office.room).toBe(1);
    expect(office.canSkip).toBe(false);
  });
});
