import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';
import { createDirector, modelFromSettings } from './director.ts';
import { Booth, restActor, wakeActor } from './voice.ts';

/** Serves /api/director and /api/voice while developing and previewing. */
export function directorPlugin(): Plugin {
  const log = (m: string) => console.log(`[director] ${m}`);
  const booth = new Booth(undefined, log);
  const direct = createDirector({ model: modelFromSettings(process.env), onLines: (lines) => booth.record(lines), log });
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'GET') wakeActor();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > 10_000) { res.writeHead(413).end(); return; }
      chunks.push(chunk as Buffer);
    }
    const headers = new Headers();
    for (const name of ['origin', 'host', 'content-type']) {
      const value = req.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const response = await direct(new Request('http://localhost/api/director', {
      method: req.method ?? 'GET', headers, ...(hasBody ? { body: Buffer.concat(chunks).toString('utf8') } : {}),
    }));
    res.writeHead(response.status, { 'content-type': 'application/json' }).end(await response.text());
  };
  const use = (server: { middlewares: Connect.Server; httpServer?: { once(event: 'close', act: () => void): unknown } | null }) => {
    server.httpServer?.once('close', restActor);
    server.middlewares.use('/api/voice', (req, res, next) => {
      booth.answer((req.url ?? '').slice(1)).then(async (r) => res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()))).catch(next);
    });
    server.middlewares.use('/api/director', (req, res, next) => { handle(req, res).catch(next); });
  };
  return { name: 'director', configureServer: use, configurePreviewServer: use };
}
