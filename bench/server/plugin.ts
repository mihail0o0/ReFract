import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Plugin, ViteDevServer } from 'vite';
import {
  closeBrowser,
  findScene,
  hasReference,
  listFeedback,
  loadProfile,
  loadScenes,
  profileKey,
  saveFeedback,
  saveProfile,
  scoreScene,
  type FeedbackInput,
} from './bench';

function originOf(server: ViteDevServer): string {
  const addr = server.httpServer?.address() as AddressInfo | null;
  return `http://localhost:${addr?.port ?? 5173}`;
}

async function body<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as T;
}

function send(res: ServerResponse, status: number, data: unknown): void {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(data));
}

/** Bench API mounted on the Vite dev server under /api. */
export function benchApi(): Plugin {
  return {
    name: 'refract-bench-api',
    configureServer(server) {
      server.httpServer?.on('close', () => void closeBrowser());
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://x');
        if (!url.pathname.startsWith('/api/')) return next();
        try {
          const route = `${req.method} ${url.pathname}`;
          if (route === 'GET /api/scenes') {
            const file = loadScenes();
            return send(res, 200, {
              ...file,
              scenes: file.scenes.map((s) => ({ ...s, hasReference: hasReference(s.id), profile: profileKey(s) })),
            });
          }
          const prof = url.pathname.match(/^\/api\/profiles\/([a-z]+-[a-z]+)$/);
          if (prof) {
            const key = prof[1]!;
            if (req.method === 'GET') return send(res, 200, loadProfile(key));
            if (req.method === 'PUT') {
              saveProfile(key, await body(req));
              return send(res, 200, { ok: true });
            }
          }
          if (route === 'POST /api/score') {
            const { sceneId, params } = await body<{ sceneId: string; params?: Record<string, unknown> }>(req);
            findScene(sceneId);
            const r = await scoreScene(originOf(server), sceneId, params);
            return send(res, 200, {
              score: r.score,
              heatmap: `data:image/png;base64,${r.heatmapPng.toString('base64')}`,
            });
          }
          if (route === 'GET /api/feedback') return send(res, 200, listFeedback());
          if (route === 'POST /api/feedback') {
            const item = await saveFeedback(originOf(server), await body<FeedbackInput>(req));
            return send(res, 200, item);
          }
          send(res, 404, { error: `No route ${route}` });
        } catch (err) {
          send(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}
