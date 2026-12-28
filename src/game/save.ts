export interface Save { muted: boolean; attempts: number; best: { lives: number; seconds: number } | null; recent: Outcome[];
  /** Fastest Key Office and Night Shift, in seconds. */
  office: number | null; night: number | null;
  /** The most rent won back in one Getaway, in coins. */
  chase: number | null;
  /** Fastest Moving Day, Rooftops, Laundromat and High Tide, in seconds, and the most points at a Block Party. */
  street: number | null; roofs: number | null; laundry: number | null; tide: number | null; party: number | null;
  /** Fastest Showdown, in seconds. */
  duel: number | null }
/** The levels that keep one number each. */
const SCORES = ['office', 'night', 'chase', 'street', 'roofs', 'laundry', 'tide', 'party', 'duel'] as const;
/** What has to be beaten before the Landlord will face you. A level only counts when nothing in it was skipped. */
const BEFORE_DUEL = SCORES.filter((id) => id !== 'duel');
export const LEVELS_BEFORE_DUEL = BEFORE_DUEL.length + 1;
export const levelsBeaten = (save: Save): number => BEFORE_DUEL.filter((id) => save[id] !== null).length + Number(save.best !== null);
/** For testing only: adding ?unlock to the address opens the Showdown. The built game ignores it. */
const UNLOCKED = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('unlock');
export const duelIsOpen = (save: Save): boolean => UNLOCKED || levelsBeaten(save) === LEVELS_BEFORE_DUEL;
/** How a finished attempt went. The crew remember the last few. */
export interface Outcome { won: boolean; bossLeft: number }

const KEY = 'dead-crew';
const EMPTY: Save = { muted: false, attempts: 0, best: null, recent: [], office: null, night: null, chase: null, street: null, roofs: null, laundry: null, tide: null, party: null, duel: null };
const REMEMBERED = 5;

export function remember(save: Save, outcome: Outcome): void {
  save.recent = [...save.recent, outcome].slice(-REMEMBERED);
}

/** Progress stays on this device. If storage is blocked, the game still works. */
export function load(): Save {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    const best = saved.best;
    return {
      muted: saved.muted === true,
      attempts: Number.isFinite(saved.attempts) ? saved.attempts! : 0,
      best: best && Number.isFinite(best.lives) && Number.isFinite(best.seconds) ? best : null,
      recent: (Array.isArray(saved.recent) ? saved.recent : [])
        .filter((o) => o && typeof o.won === 'boolean' && Number.isFinite(o.bossLeft)).slice(-REMEMBERED),
      ...Object.fromEntries(SCORES.map((id) => [id, Number.isFinite(saved[id]) ? saved[id]! : null])) as Pick<Save, (typeof SCORES)[number]>,
    };
  } catch { return { ...EMPTY }; }
}

export function store(save: Save): void {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage is optional */ }
}

export function isBetter(next: { lives: number; seconds: number }, old: Save['best']): boolean {
  return !old || next.lives < old.lives || (next.lives === old.lives && next.seconds < old.seconds);
}
