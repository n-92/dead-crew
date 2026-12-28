import { createDirector, type DirectorOptions } from '../../server/director';

/** The real server with only its network replaced, so requests are built and answers parsed for real. */
export function fakeModel(reply: () => Response | Promise<Response>, options: DirectorOptions = {}) {
  const sent: Record<string, any>[] = [];
  const direct = createDirector({ ...options, fetch: async (_url, init) => { sent.push(JSON.parse(String(init?.body))); return reply(); } });
  return { sent, direct };
}
export const says = (content: string, finish_reason = 'stop') => Response.json({ choices: [{ index: 0, finish_reason, message: { role: 'assistant', content } }] });
