import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { Feed } from '../src/feed.ts';
import { openapi } from '../src/openapi.ts';
import { merge, readCatalog, readCodex, statusOf } from '../src/resets.ts';
import { createApi } from '../src/server.ts';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-10T03:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
// 아래의 소식은 모두 시험용으로 지어낸 것입니다.
const event = (id: string, at: number, over: object = {}) => ({ id, date: iso(at), kind: 'reset', url: `https://x.com/example/status/${id}`, note: `Made-up note ${id}`, verification: 'curated', ...over });
const post = (id: string, at: number, over: object = {}) => ({ id, reset_type: 'regular', announced_at: iso(at), text: 'Made-up post', source: { type: 'x_post', url: `https://x.com/example/status/${id}` }, ...over });

function fake() {
  const w = { events: {} as Record<string, unknown[]>, latest: null as object | null, scheduled: null as object | null, down: '', slow: 0, asked: [] as string[] };
  const get = (async (url: string, init: RequestInit) => {
    w.asked.push(new URL(url).host);
    assert.equal(init.redirect, 'error');
    if (w.slow) await new Promise((r) => setTimeout(r, w.slow));
    if (w.down.includes(new URL(url).host)) return new Response('', { status: 503 });
    return Response.json(url.includes('claude-resets') ? { providers: Object.fromEntries(Object.entries(w.events).map(([k, events]) => [k, { events }])) } : { data: { latest_reset: w.latest, scheduled_reset: w.scheduled } });
  }) as unknown as typeof fetch;
  return { w, get };
}
async function start(t: TestContext, patience?: number) {
  t.mock.method(console, 'error', () => {});
  const { w, get } = fake();
  const clock = { now: NOW };
  const server = createApi({ feed: new Feed(get, patience), clock: () => clock.now });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = async (path: string, init?: RequestInit) => {
    const r = await fetch(base + path, init);
    const s = await r.text();
    return { code: r.status, headers: r.headers, body: s ? JSON.parse(s) : null };
  };
  return { w, clock, ask, base };
}

test('목록을 읽고, 모르는 모양과 한도만 올린 소식은 버린다', () => {
  const list = readCatalog({ providers: {
    claude: { events: [
      event('1', NOW, { resetType: 'banked', usableUntil: '2026-12-25T07:59:00Z', scope: 'Pro + Max', conditions: ['One reset.', 7], note: ' Gave\u202e one\n reset https://t.co/abc ' }),
      event('2', NOW, { resetType: 'banked', resetCoverage: 'fable', bankedDeadlines: [{ scope: 'Max', usableUntil: '2027-03-09T07:59:00Z' }, { scope: 'Pro', usableUntil: '2026-12-17T07:59:00Z', conditions: ['Once'] }, { scope: 'Team' }] }),
      event('3', NOW, { kind: 'policy' }), event('4 5', NOW), { ...event('6', NOW), date: '어제' }, { ...event('7', NOW), date: '2026-12-01' }, null, 'x',
    ] },
    grok: { events: [event('8', NOW, { url: 'javascript:alert(1)', verification: 'provisional' })] },
    other: { events: [event('9', NOW)] },
    muse: null,
  } });
  assert.deepEqual(list.map((r) => [r.id, r.provider, r.type, r.deadlines.map((d) => [d.scope, d.until]), r.note, r.url, r.verification]), [
    ['1', 'claude', 'banked', [[null, '2026-12-25T07:59:00.000Z']], 'Gave one reset', 'https://x.com/example/status/1', 'curated'],
    ['2', 'claude', 'banked', [['Pro', '2026-12-17T07:59:00.000Z'], ['Max', '2027-03-09T07:59:00.000Z']], 'Made-up note 2', 'https://x.com/example/status/2', 'curated'],
    ['8', 'grok', 'regular', [], null, null, 'provisional'],
  ]);
  assert.deepEqual(list[0]!.conditions, ['One reset.']);
  assert.deepEqual([list[1]!.title.ko, list[1]!.title.en], ['클로드 초기화권 지급 (fable 모델만)', 'Claude banked reset granted (fable only)']);
  assert.throws(() => readCatalog({ hello: 1 }));
  assert.throws(() => readCodex([]));
});

test('X의 글을 옮긴 설명은 싣지 않는다', () => {
  const notes = (provider: string, events: unknown[]) => readCatalog({ providers: { [provider]: { events } } }).map((r) => r.note);
  assert.deepEqual(notes('claude', [
    event('1', NOW, { note: 'Reset 5-hour and weekly limits for all users.' }), event('2', NOW, { note: "We've reset limits for everyone." }), event('3', NOW, { note: 'Limits are back. Enjoy!' }), event('4', NOW, { note: 'Reset done 🚀' }),
    event('5', NOW, { note: 'Reset limits for all users.', verification: 'provisional' }), event('6', NOW, { note: undefined }),
  ]), ['Reset 5-hour and weekly limits for all users.', null, null, null, null, null]);
  for (const p of ['codex', 'gemini', 'grok', 'muse']) assert.deepEqual(notes(p, [event('1', NOW, { note: 'Reset 5-hour and weekly limits for all users.' })]), [null], p);
});

test('예고를 읽되 글은 싣지 않고, 같은 초기화를 두 번 세지 않는다', () => {
  const codex = readCodex({ data: { latest_reset: post('11', NOW), scheduled_reset: post('12', NOW, { scheduled_for: iso(NOW + DAY), reset_type: 'banked' }) } });
  assert.deepEqual(codex.map((r) => [r.id, r.type, r.status, r.scheduledFor, r.note, r.url]), [
    ['scheduled-12', 'banked', 'scheduled', iso(NOW + DAY), null, 'https://x.com/example/status/12'],
    ['11', 'regular', 'announced', null, null, 'https://x.com/example/status/11'],
  ]);
  const catalog = (id: string, at: number) => readCatalog({ providers: { codex: { events: [event(id, at)] } } });
  assert.deepEqual(merge(catalog('11', NOW), codex).map((r) => [r.id, r.source]), [['11', 'claude-resets.com'], ['scheduled-12', 'codex-resets.com']]);
  assert.deepEqual(merge(catalog('observed-1', NOW - 10 * 60_000), codex).map((r) => r.id), ['scheduled-12', 'observed-1'], '번호가 달라도 때가 가까우면 같은 것');
  assert.deepEqual(merge(catalog('10', NOW - DAY), codex).map((r) => r.id), ['11', 'scheduled-12', '10'], '목록에 아직 없는 새 초기화는 더한다');
  assert.deepEqual(readCodex({ data: { latest_reset: null, scheduled_reset: null } }), []);
});

test('쓸 수 있는 초기화권만 골라 준다', () => {
  const banked = (id: string, at: number, over: object = {}) => event(id, at, { resetType: 'banked', ...over });
  const all = merge(readCatalog({ providers: { codex: { events: [
    event('1', NOW - 3 * DAY), event('2', NOW - 9 * DAY), banked('3', NOW - 2 * DAY), banked('4', NOW - 15 * DAY), banked('5', NOW - 40 * DAY, { usableUntil: iso(NOW + 1) }), banked('6', NOW - DAY, { usableUntil: iso(NOW - 1) }),
    banked('7', NOW - 50 * DAY, { bankedDeadlines: [{ usableUntil: iso(NOW - DAY) }, { usableUntil: iso(NOW + DAY) }] }),
  ] } } }), []);
  const [codex, grok] = statusOf(all, ['codex', 'grok'], NOW);
  assert.deepEqual([codex!.lastReset!.id, codex!.usable.map((r) => r.id)], ['1', ['3', '5', '7']]);
  assert.deepEqual([grok!.lastReset, grok!.scheduled, grok!.usable], [null, [], []]);
});

test('조건에 맞는 것만 새것부터 나눠 준다', async (t) => {
  const { w, ask } = await start(t);
  w.events = { claude: [event('1', NOW - 3 * DAY, { resetType: 'banked' }), event('2', NOW - DAY)], codex: [event('3', NOW - 2 * DAY)], gemini: [event('4', NOW - 4 * DAY)] };
  w.scheduled = post('5', NOW - HOUR, { scheduled_for: null });
  const ids = async (q: string) => (await ask(`/v1/resets${q}`)).body.data.map((r: { id: string }) => r.id);
  assert.deepEqual(await ids(''), ['scheduled-5', '2', '3', '1', '4']);
  assert.deepEqual(await ids('?provider=claude,gemini'), ['2', '1', '4']);
  assert.deepEqual(await ids('?type=banked'), ['1']);
  assert.deepEqual(await ids('?status=scheduled'), ['scheduled-5']);
  assert.deepEqual(await ids(`?since=${iso(NOW - 2 * DAY)}`), ['scheduled-5', '2', '3']);
  const page = (await ask('/v1/resets?limit=2&offset=3')).body;
  assert.deepEqual([page.data.length, page.pagination], [2, { total: 5, limit: 2, offset: 3, hasMore: false }]);
  assert.deepEqual((await ask('/v1/status?provider=codex')).body.data.map((s: { provider: string; scheduled: unknown[] }) => [s.provider, s.scheduled.length]), [['codex', 1]]);
  assert.equal(w.asked.length, 2, '15분 안에는 다시 묻지 않는다');
});

test('틀린 조건은 출처에 묻지 않고 바로 알려 준다', async (t) => {
  const { w, ask } = await start(t);
  for (const [q, name] of [['provider=gpt', 'provider'], ['provider=', 'provider'], ['provider=constructor', 'provider'], ['type=x', 'type'], ['limit=0', 'limit'], ['limit=201', 'limit'], ['limit=1e2', 'limit'], ['offset=-1', 'offset'], ['since=yesterday', 'since'], ['since=2026-13-01', 'since'], ['kind=reset', 'kind']]) {
    const r = await ask(`/v1/resets?${q}`);
    assert.deepEqual([q, r.code, r.body.error.code, r.body.error.parameter], [q, 400, 'invalid_parameter', name]);
  }
  assert.equal((await ask('/v1/none')).code, 404);
  assert.equal((await ask('/constructor')).code, 404);
  const wrong = await ask('/v1/resets', { method: 'POST', body: '{}' });
  assert.deepEqual([wrong.code, wrong.headers.get('allow')], [405, 'GET, HEAD, OPTIONS']);
  assert.deepEqual(w.asked, []);
});

test('한 곳이 막혀도 답하고, 막힌 것을 알린다', async (t) => {
  const { w, clock, ask } = await start(t);
  w.down = 'claude-resets.com codex-resets.com';
  const none = await ask('/v1/status');
  assert.deepEqual([none.code, none.body.error.code, none.headers.get('retry-after')], [503, 'sources_unavailable', '120']);
  w.down = 'claude-resets.com';
  w.latest = post('1', NOW);
  assert.equal((await ask('/v1/status')).code, 503, '막혔던 곳에 바로 또 묻지 않는다');
  clock.now += 2 * 60_000;
  const half = (await ask('/v1/resets')).body;
  assert.deepEqual([half.data.map((r: { id: string }) => r.id), half.meta.sources.map((s: { ok: boolean }) => s.ok)], [['1'], [false, true]]);
  w.down = '';
  w.events = { claude: [event('2', NOW)] };
  clock.now += 2 * 60_000;
  assert.equal((await ask('/v1/resets')).body.data.length, 2);
  w.down = 'claude-resets.com';
  clock.now += 15 * 60_000;
  const kept = (await ask('/v1/resets')).body;
  assert.deepEqual([kept.data.length, kept.meta.sources[0].ok, kept.meta.sources[0].updatedAt], [2, false, iso(NOW + 4 * 60_000)], '알던 것은 잊지 않는다');
});

test('한꺼번에 물어도 출처에는 한 번만 묻고, 느리면 있던 것을 준다', async (t) => {
  const { w, clock, ask } = await start(t, 30);
  w.events = { claude: [event('1', NOW)] };
  w.slow = 200;
  const first = await Promise.all([ask('/v1/status'), ask('/v1/resets'), ask('/v1/resets')]);
  assert.deepEqual([first.map((r) => r.code), w.asked.length], [[200, 200, 200], 2]);
  w.events = { claude: [event('1', NOW), event('2', NOW + HOUR)] };
  clock.now += HOUR;
  assert.equal((await ask('/v1/resets')).body.data.length, 1);
  await new Promise((r) => setTimeout(r, 260));
  assert.equal((await ask('/v1/resets')).body.data.length, 2);
  assert.equal(w.asked.length, 4);
});

test('바뀐 것이 없으면 304로 답한다', async (t) => {
  const { w, clock, ask } = await start(t);
  w.events = { claude: [event('1', NOW - DAY)] };
  const etag = (await ask('/v1/resets')).headers.get('etag')!;
  clock.now += HOUR;
  assert.equal((await ask('/v1/resets', { headers: { 'if-none-match': etag } })).code, 304);
  assert.equal((await ask('/v1/status', { headers: { 'if-none-match': etag } })).code, 200);
  w.events.claude!.push(event('2', NOW));
  clock.now += HOUR;
  assert.equal((await ask('/v1/resets', { headers: { 'if-none-match': etag } })).code, 200);
  const head = await ask('/v1/resets', { method: 'HEAD' });
  assert.deepEqual([head.code, head.body, head.headers.get('access-control-allow-origin')], [200, null, '*']);
});

test('설명서(openapi.json)에 적힌 모양 그대로 답한다', async (t) => {
  const { w, ask } = await start(t);
  w.events = { claude: [event('1', NOW, { resetType: 'banked', scope: 'Max', usableUntil: iso(NOW + DAY), bankedDeadlines: [{ usableUntil: iso(NOW + DAY), scope: 'Pro', conditions: ['Once'] }], conditions: ['Once'] })], codex: [event('2', NOW)] };
  w.scheduled = post('3', NOW, { scheduled_for: iso(NOW + DAY) });
  type Schema = { $ref?: string; anyOf?: Schema[]; type?: string | string[]; enum?: string[]; items?: Schema; required?: string[]; properties?: Record<string, Schema> };
  const wrong = (v: unknown, s: Schema, at: string): string[] => {
    if (s.$ref) return wrong(v, (openapi.components.schemas as unknown as Record<string, Schema>)[s.$ref.split('/').at(-1)!]!, at);
    if (s.anyOf) return s.anyOf.some((o) => !wrong(v, o, at).length) ? [] : [`${at}: 맞는 모양이 없음`];
    const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
    if (![s.type].flat().includes(kind)) return [`${at}: ${kind}`];
    if (s.enum && !s.enum.includes(v as string)) return [`${at}: ${v}`];
    if (kind === 'array') return (v as unknown[]).flatMap((x, i) => wrong(x, s.items!, `${at}[${i}]`));
    if (kind !== 'object') return [];
    const o = v as Record<string, unknown>;
    return [...s.required!.filter((k) => !(k in o)).map((k) => `${at}.${k} 없음`), ...Object.entries(o).flatMap(([k, x]) => (s.properties![k] ? wrong(x, s.properties![k]!, `${at}.${k}`) : [`${at}.${k} 안 적힘`]))];
  };
  const spec = (await ask('/openapi.json')).body;
  for (const path of ['/v1/status', '/v1/resets']) assert.deepEqual(wrong((await ask(path)).body, spec.paths[path].get.responses[200].content['application/json'].schema, path), []);
  assert.deepEqual(wrong((await ask('/v1/resets?limit=x')).body, { $ref: '#/components/schemas/Error' }, '오류'), []);
});

test('첫 주소는 브라우저에는 화면을, 프로그램에는 갈 수 있는 주소를 준다', async (t) => {
  const { w, ask, base } = await start(t);
  assert.deepEqual((await ask('/')).body.endpoints, ['/v1/status', '/v1/resets', '/openapi.json', '/health']);
  const page = await fetch(base, { headers: { accept: 'text/html,*/*;q=0.8' } });
  assert.deepEqual([page.status, page.headers.get('content-type'), page.headers.get('vary')], [200, 'text/html; charset=utf-8', 'Accept']);
  assert.match(page.headers.get('content-security-policy')!, /^default-src 'none'; script-src 'self';/);
  const html = await page.text();
  for (const [, file] of html.matchAll(/(?:src|href)="([\w.]+)"/g)) assert.equal((await fetch(`${base}/${file}`)).status, 200, file);
  assert.deepEqual(w.asked, [], '화면만 열어서는 출처에 묻지 않는다');
});

test('화면의 두 말에 빠진 글이 없고, 쓰는 자리가 모두 있다', () => {
  const [html, js] = ['index.html', 'app.js'].map((f) => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')) as [string, string];
  const text = new Function('SPAN', `return ${js.match(/const TEXT = (\{[\s\S]*?\n\});/)![1]}`)(90) as { ko: object; en: object };
  assert.deepEqual(Object.keys(text.ko).sort(), Object.keys(text.en).sort());
  for (const [, key] of js.matchAll(/\bt\(\)\.(\w+)/g)) assert.ok(key! in text.ko, key);
  for (const [, id] of js.matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(!js.includes('innerHTML'), '남이 쓴 글을 HTML로 넣지 않는다');
});
