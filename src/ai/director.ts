import { tidy } from './lines';
import { plansFor } from './plans';
import { scriptedRoom } from './room-script';
import type { Direction, Plan, Report, RoomDirection, RoomReport, Spoken } from './schema';
import { scripted } from './script';

const PLANS: readonly Plan[] = ['charge', 'rings', 'fans', 'guards', 'hunter'];
/** Longer than this and the player is already waiting, so the written lines step in. */
const PATIENCE_MS = 5000;

export interface Directed<D = Direction> { direction: D; source: 'ai' | 'script' }

/** Asks the server for the next scene. It always answers, falling back to written lines. */
export class Director {
  /** Set when the server says it has no AI set up, so we stop asking until the page reloads. */
  private unavailable = false;

  /** Gets the model out of bed while the player is still on the menu. */
  wake(): void { fetch('api/director').catch(() => {}); }

  ask(report: Report): Promise<Directed> { return this.send(report, scripted(report), clean); }
  askRoom(report: RoomReport): Promise<Directed<RoomDirection>> { return this.send(report, scriptedRoom(report), (raw) => cleanRoom(raw, report)); }

  private async send<D>(report: Report | RoomReport, written: D, check: (raw: unknown) => D | null): Promise<Directed<D>> {
    const fallback: Directed<D> = { direction: written, source: 'script' };
    if (this.unavailable) return fallback;
    try {
      const response = await fetch('api/director', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(PATIENCE_MS),
      });
      if (response.status === 503 || response.status === 404) this.unavailable = true;
      if (!response.ok) return fallback;
      const direction = check(await response.json());
      return direction ? { direction, source: 'ai' } : fallback;
    } catch {
      return fallback;
    }
  }
}

/** Never trust text from a network: check the shape and keep lines short enough to read. */
export function clean(raw: unknown): Direction | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const d = raw as Record<string, unknown>;
  const plan = PLANS.find((p) => p === d.plan);
  const taunt = tidy(d.taunt);
  const banter = pair(d.banter);
  const bossArrives = spoken(d.bossArrives);
  const lowHealth = spoken(d.lowHealth);
  const bossAngry = spoken(d.bossAngry);
  if (!plan || !taunt || banter.length === 0 || !bossArrives || !lowHealth || !bossAngry) return null;
  return { plan, taunt, banter, bossArrives, lowHealth, bossAngry };
}

/** As above, and the plan has to be one that was on offer for this report. */
export function cleanRoom(raw: unknown, report: RoomReport): RoomDirection | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const d = raw as Record<string, unknown>;
  const plan = plansFor(report).find((p) => p === d.plan);
  const taunt = tidy(d.taunt);
  const banter = pair(d.banter);
  const trouble = spoken(d.trouble);
  return plan && taunt && banter.length > 0 && trouble ? { plan, taunt, banter, trouble } : null;
}

const pair = (raw: unknown): Spoken[] => (Array.isArray(raw) ? raw.map(spoken).filter((s) => s !== null).slice(0, 2) : []);

function spoken(raw: unknown): Spoken | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { speaker, line } = raw as Record<string, unknown>;
  const text = tidy(line);
  return (speaker === 'juno' || speaker === 'mika') && text ? { speaker, line: text } : null;
}
