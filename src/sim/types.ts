import type { BoatKind, ChaseState } from './chase/chase';
import type { NightState } from './night/night';
import type { OfficeState } from './office/office';
import type { CharacterId, EnemyKind, TacticId } from './config';
import type { Bundle, LaundryState } from './laundry/laundry';
import type { DuelState, Move } from './duel/duel';
import type { PartyState } from './party/party';
import type { RoofsState } from './roofs/roofs';
import type { StreetState } from './street/street';
import type { TideState } from './tide/tide';

export interface Input {
  moveX: number;
  moveZ: number;
  dash: boolean;
  /** Angle to shoot at, or null to shoot the nearest robot automatically. */
  aim: number | null;
}

/** One tick of a past life. Ghosts repeat these exactly. */
export interface Frame { x: number; z: number; facing: number; aim: number | null; dashing: boolean }
export interface Recording { character: CharacterId; frames: Frame[] }

/** Anything drawn on screen keeps its last position so the view can smooth movement. */
export interface Body { id: number; x: number; z: number; prevX: number; prevZ: number; facing: number }

export interface Actor extends Body {
  character: CharacterId;
  hp: number;
  gunCooldown: number;
  dashTicks: number;
  dashCooldown: number;
  dashX: number;
  dashZ: number;
  safeTicks: number;
}

export interface Ghost extends Actor { recording: Recording }

export interface Enemy extends Body { kind: EnemyKind; hp: number; age: number; hitAt: number }

export interface Bullet extends Body {
  friendly: boolean;
  /** Which robot fired it, or null for the crew. */
  from: EnemyKind | null;
  vx: number;
  vz: number;
  life: number;
  damage: number;
}

export type GameEvent =
  | { type: 'shot'; x: number; z: number; character: CharacterId; ghost: boolean }
  | { type: 'spark'; x: number; z: number }
  | { type: 'broken'; x: number; z: number; kind: EnemyKind }
  | { type: 'hurt'; x: number; z: number; by: EnemyKind }
  | { type: 'dash'; x: number; z: number }
  | { type: 'blocked'; x: number; z: number }
  | { type: 'ghostGone'; x: number; z: number; character: CharacterId }
  | { type: 'bossArrives' }
  | { type: 'bossWindup' }
  | { type: 'jump' | 'splash' | 'stomp' | 'wipeout' | 'coin' | 'burst'; x: number; z: number }
  | { type: 'sunk'; x: number; z: number; kind: BoatKind }
  | { type: 'spotted' | 'caught' | 'lured' | 'shrug' | 'gotDeed' | 'escaped'; x: number; z: number }
  | { type: 'bump' | 'honk' | 'boxUp' | 'boxIn'; x: number; z: number }
  | { type: 'hop' | 'boing' | 'thud' | 'squashed' | 'bonk' | 'fellOff' | 'landed'; x: number; z: number }
  | { type: 'toss' | 'land' | 'refused' | 'newRow' | 'overflow'; x: number; z: number }
  | { type: 'washed'; x: number; z: number; look: Bundle['kind']; chain: number }
  | { type: 'creak' | 'boardGone' | 'fellIn' | 'waveComing' | 'waveHits' | 'saved'; x: number; z: number }
  | { type: 'swing'; x: number; z: number; step: number }
  | { type: 'whack'; x: number; z: number; heavy: boolean; counter: boolean }
  | { type: 'ouch'; x: number; z: number; by: Move }
  | { type: 'windup'; x: number; z: number; move: Move }
  | { type: 'swoosh' | 'coinOut' | 'leapUp' | 'leapDown' | 'guarded' | 'cleared' | 'ghostGo' | 'ghostHit' | 'toppled'; x: number; z: number }
  | { type: 'beat' | 'offBeat' | 'partDone'; x: number; z: number }
  | { type: 'onBeat'; x: number; z: number; ghost: boolean; streak: number }
  | { type: 'plateDown' | 'plateUp' | 'doorOpen' | 'doorShut' | 'gotKey' | 'ghostLeft'; x: number; z: number };

export type WorldStatus = 'running' | 'dead' | 'won';

export interface World {
  tick: number;
  status: WorldStatus;
  tactic: TacticId;
  player: Actor;
  ghosts: Ghost[];
  enemies: Enemy[];
  bullets: Bullet[];
  recording: Recording;
  /** What happened this tick, for drawing and sound. Cleared every step. */
  events: GameEvent[];
  nextId: number;
  /** Only in the Key Office: its room, buttons and doors. */
  office?: OfficeState;
  /** Only on the Night Shift: its guards, the deed and the way out. */
  night?: NightState;
  /** Only in the Getaway: the water ahead, the boats and the coins. */
  chase?: ChaseState;
  /** Only on Moving Day: the lanes, their carts and the boxes. */
  street?: StreetState;
  /** Only on the Rooftops: how high you are, and the robots up there. */
  roofs?: RoofsState;
  /** Only in the Laundromat: the belts and what is in your hands. */
  laundry?: LaundryState;
  /** Only at High Tide: the boards, the waves and what is left to save. */
  tide?: TideState;
  /** Only at the Block Party: the song, the tiles and what your ghosts repeat. */
  party?: PartyState;
  /** Only in the Showdown: the Landlord, his coins and how you both are. */
  duel?: DuelState;
}
