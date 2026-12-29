import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import { Feed } from './feed.ts';
import { openapi } from './openapi.ts';
import { PROVIDER_IDS, statusOf, type Provider, type Snapshot } from './resets.ts';

class Wrong extends Error {
  parameter: string;
  constructor(parameter: string, message: string) {
    super(message);
    this.parameter = parameter;
  }
}
/** 주소에 붙은 조건을 읽습니다. 모르는 이름이나 값은 조용히 넘기지 않고 알려 줍니다. */
function reader(q: URLSearchParams, known: string[]) {
  for (const k of q.keys()) if (!known.includes(k)) throw new Wrong(k, `Unknown parameter. Use one of: ${known.join(', ')}`);
  const pick = <T extends string>(name: string, from: readonly T[]): T | null => {
    const v = q.get(name);
    if (v === null) return null;
    if (!from.includes(v as T)) throw new Wrong(name, `Must be one of: ${from.join(', ')}`);
    return v as T;
  };
  return {
    pick,
    providers(): Provider[] {
      const v = q.get('provider');
      if (v === null) return PROVIDER_IDS;
      const asked = v.split(',');
      for (const p of asked) if (!PROVIDER_IDS.includes(p as Provider)) throw new Wrong('provider', `Must be one or more of: ${PROVIDER_IDS.join(', ')}`);
      return PROVIDER_IDS.filter((p) => asked.includes(p));
    },
    whole(name: string, basic: number, min: number, max: number): number {
      const v = q.get(name);
      if (v === null) return basic;
      const n = /^\d{1,6}$/.test(v) ? Number(v) : NaN;
      if (!(n >= min && n <= max)) throw new Wrong(name, `Must be a whole number from ${min} to ${max}`);
      return n;
    },
    time(name: string): number | null {
      const v = q.get(name);
      if (v === null) return null;
      const t = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d))?$/.test(v) ? Date.parse(v) : NaN;
      if (Number.isNaN(t)) throw new Wrong(name, 'Must be an ISO 8601 date, or a date and time with a time zone, like 2026-12-01T00:00:00Z');
      return t;
    },
  };
}

/** 브라우저로 열었을 때 보여 주는 화면. API와 같은 답을 받아서 그립니다. */
const FILES: Record<string, { body: Buffer; type: string }> = Object.fromEntries(([['/', 'index.html', 'text/html'], ['/app.js', 'app.js', 'text/javascript'], ['/style.css', 'style.css', 'text/css']] as const)
  .map(([path, name, type]) => [path, { body: readFileSync(new URL(`../web/${name}`, import.meta.url)), type: `${type}; charset=utf-8` }]));
export const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

type Answer = { data: unknown } & Record<string, unknown>;
const ROUTES: Record<string, (q: URLSearchParams, s: Snapshot, now: number) => Answer> = {
  '/v1/status': (q, s, now) => ({ data: statusOf(s.resets, reader(q, ['provider']).providers(), now) }),
  '/v1/resets': (q, s) => {
    const r = reader(q, ['provider', 'type', 'status', 'since', 'limit', 'offset']);
    const [providers, type, status, since] = [r.providers(), r.pick('type', ['regular', 'banked']), r.pick('status', ['announced', 'scheduled']), r.time('since')];
    const [limit, offset] = [r.whole('limit', 50, 1, 200), r.whole('offset', 0, 0, 100_000)];
    const all = s.resets.filter((x) => providers.includes(x.provider) && (!type || x.type === type) && (!status || x.status === status) && (since === null || Date.parse(x.announcedAt) >= since));
    return { data: all.slice(offset, offset + limit), pagination: { total: all.length, limit, offset, hasMore: offset + limit < all.length } };
  },
};

export function createApi({ feed = new Feed(), clock = Date.now }: { feed?: Feed; clock?: () => number } = {}): http.Server {
  const server = http.createServer((req, res) => {
    const send = (code: number, value: unknown, more: http.OutgoingHttpHeaders = {}) => {
      const text = `${JSON.stringify(value, null, 2)}\n`;
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag, Retry-After', 'x-content-type-options': 'nosniff', ...more });
      res.end(req.method === 'HEAD' ? undefined : text);
    };
    const fail = (code: number, error: { code: string; message: string; parameter?: string }, more?: http.OutgoingHttpHeaders) => send(code, { error }, more);
    const answer = async () => {
      if (req.method === 'OPTIONS') return void res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD', 'access-control-allow-headers': 'If-None-Match', 'access-control-max-age': '86400' }).end();
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, { code: 'method_not_allowed', message: 'Only GET and HEAD are supported.' }, { allow: 'GET, HEAD, OPTIONS' });
      const raw = `http://localhost${req.url ?? '/'}`;
      if (!req.url?.startsWith('/') || !URL.canParse(raw)) return fail(400, { code: 'invalid_url', message: 'The URL could not be read.' });
      const url = new URL(raw);
      if (url.pathname === '/health') return send(200, { ok: true });
      if (url.pathname === '/openapi.json') return send(200, openapi, { 'cache-control': 'public, max-age=3600' });
      const file = Object.hasOwn(FILES, url.pathname) ? FILES[url.pathname] : undefined;
      // 첫 주소는 브라우저에는 화면을, 프로그램에는 갈 수 있는 주소를 줍니다.
      if (url.pathname === '/' && !req.headers.accept?.includes('text/html')) return send(200, { name: 'ai-resets-api', endpoints: [...Object.keys(ROUTES), '/openapi.json', '/health'] }, { vary: 'Accept' });
      if (file) return void res.writeHead(200, { 'content-type': file.type, 'content-length': file.body.length, 'cache-control': 'no-cache', vary: 'Accept', 'content-security-policy': POLICY, 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : file.body);
      const route = Object.hasOwn(ROUTES, url.pathname) ? ROUTES[url.pathname] : undefined;
      if (!route) return fail(404, { code: 'not_found', message: `Try ${Object.keys(ROUTES).join(' or ')}.` });
      try {
        // 조건이 틀렸으면 출처에 묻기 전에 알려 줍니다.
        route(url.searchParams, { resets: [], sources: [] }, 0);
      } catch (e) {
        if (!(e instanceof Wrong)) throw e;
        return fail(400, { code: 'invalid_parameter', message: e.message, parameter: e.parameter.slice(0, 60) });
      }
      const snapshot = await feed.read(clock());
      if (!snapshot) return fail(503, { code: 'sources_unavailable', message: 'No source could be reached yet. Try again in a few minutes.' }, { 'retry-after': '120' });
      const found = route(url.searchParams, snapshot, clock());
      // 받은 때만 바뀌었으면 같은 답으로 봅니다.
      const etag = `W/"${createHash('sha256').update(JSON.stringify([found, snapshot.sources.map((s) => s.ok)])).digest('base64url').slice(0, 27)}"`;
      const headers = { etag, 'cache-control': 'public, max-age=60' };
      if (req.headers['if-none-match']?.split(',').some((t) => t.trim() === etag)) return void res.writeHead(304, { ...headers, 'access-control-allow-origin': '*' }).end();
      send(200, { ...found, meta: { version: 'v1', sources: snapshot.sources } }, headers);
    };
    answer().catch((e: Error) => {
      console.error('답하지 못했습니다:', e.message);
      if (res.headersSent) res.destroy();
      else fail(500, { code: 'internal_error', message: 'Something went wrong.' });
    });
  });
  server.requestTimeout = 15_000;
  return server;
}
