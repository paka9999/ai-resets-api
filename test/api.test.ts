import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { Feed } from '../src/feed.ts';
import { openapi } from '../src/openapi.ts';
import { merge, PROVIDER_IDS, readCatalog, readClaudeAhead, readTokenResets, readTracker, readWithAhead, SOURCE_IDS, SOURCES, statusOf, type Reset } from '../src/resets.ts';
import { createApi } from '../src/server.ts';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-12-10T03:00:00Z');
const iso = (t: number) => new Date(t).toISOString();
// 아래의 소식은 모두 시험용으로 지어낸 것입니다.
const event = (id: string, at: number, over: object = {}) => ({ id, date: iso(at), kind: 'reset', url: `https://x.com/example/status/${id}`, note: `Made-up note ${id}`, verification: 'curated', ...over });
const spare = (id: string, at: number, over: object = {}) => ({ id, slug: `made-up-${id}`, provider: { slug: 'anthropic-claude' }, event_type: 'hard_reset', status: 'published', announced_at: iso(at), expires_at: null, scope: { plans: [] }, ...over });
const post = (id: string, at: number, over: object = {}) => ({ id, reset_type: 'regular', announced_at: iso(at), text: 'Made-up post', source: { type: 'x_post', url: `https://x.com/example/status/${id}` }, ...over });

function fake() {
  const w = { events: {} as Record<string, unknown[]>, lists: {} as Record<string, unknown[]>, scheduled: null as object | null, claude: null as object | null, down: '', slow: 0, asked: [] as string[] };
  const get = (async (url: string, init: RequestInit) => {
    const { host, pathname } = new URL(url);
    w.asked.push(host);
    assert.equal(init.redirect, 'error');
    if (w.slow) await new Promise((r) => setTimeout(r, w.slow));
    if (w.down === 'all' || w.down.split(' ').includes(host)) return new Response('', { status: 503 });
    return Response.json(host === 'claude-resets.com' ? { providers: Object.fromEntries(Object.entries(w.events).map(([k, events]) => [k, { events }])) } : { data: pathname.endsWith('/status') ? { scheduled_reset: host === 'codex-resets.com' ? w.scheduled : null, announced_reset: w.claude } : (w.lists[host] ?? []) });
  }) as unknown as typeof fetch;
  return { w, get };
}
async function start(t: TestContext, { patience, file }: { patience?: number; file?: string } = {}) {
  t.mock.method(console, 'error', () => {});
  const { w, get } = fake();
  const clock = { now: NOW };
  const server = createApi({ feed: new Feed({ get, patience, file }), clock: () => clock.now });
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
function folder(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ai-resets-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** 한 번 물을 때 나가는 요청 수 */
const ROUND = SOURCE_IDS.reduce((n, id) => n + SOURCES[id].api.length, 0);
const joined = (main: Reset[], codex: Reset[]) => merge({ 'claude-resets.com': main, 'codex-resets.com': codex }, { now: NOW, mainOk: true });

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
  assert.throws(() => readWithAhead('codex-resets.com', [], { data: [] }));
  assert.throws(() => readTracker('grok.si-resets.com', { data: {} }));
  assert.throws(() => readTokenResets(null));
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
  const codex = readWithAhead('codex-resets.com', { data: { latest_reset: null, scheduled_reset: post('12', NOW, { scheduled_for: iso(NOW + DAY), reset_type: 'banked' }) } }, { data: [post('11', NOW)] });
  assert.deepEqual(codex.map((r) => [r.id, r.type, r.status, r.scheduledFor, r.note, r.url]), [
    ['scheduled-12', 'banked', 'scheduled', iso(NOW + DAY), null, 'https://x.com/example/status/12'],
    ['11', 'regular', 'announced', null, null, 'https://x.com/example/status/11'],
  ]);
  const catalog = (id: string, at: number) => readCatalog({ providers: { codex: { events: [event(id, at)] } } });
  assert.deepEqual(joined(catalog('11', NOW), codex).map((r) => [r.id, r.source]), [['11', 'claude-resets.com'], ['scheduled-12', 'codex-resets.com']]);
  assert.deepEqual(joined(catalog('observed-1', NOW - 10 * 60_000), codex).map((r) => r.id), ['scheduled-12', 'observed-1'], '번호가 달라도 때가 가까우면 같은 것');
  assert.deepEqual(joined(catalog('10', NOW - DAY), codex).map((r) => r.id), ['11', 'scheduled-12', '10'], '목록에 아직 없는 새 초기화는 더한다');
  assert.deepEqual(readWithAhead('codex-resets.com', { data: { latest_reset: null, scheduled_reset: null } }, { data: [] }), []);
  // 제미나이, 그록, 뮤즈의 출처는 예고의 칸 이름이 다릅니다.
  const ahead = { scheduled_for: iso(NOW + DAY), reset_type: 'full', status: 'pending', observed_at: iso(NOW), tweet_id: '13', tweet_url: 'https://x.com/example/status/13', author: 'example', text: 'Made-up post' };
  for (const [source, ko] of [['gemini-resets.com', '제미나이'], ['grok.si-resets.com', '그록'], ['musecode-resets.com', '뮤즈']] as const) {
    assert.deepEqual(readWithAhead(source, { data: { scheduled_reset: ahead } }, { data: [] }).map((r) => [r.id, r.type, r.status, r.announcedAt, r.scheduledFor, r.title.ko, r.note, r.url]), [['scheduled-13', 'regular', 'scheduled', iso(NOW), iso(NOW + DAY), `${ko} 사용량 초기화 예고`, null, 'https://x.com/example/status/13']]);
  }
});

test('쓸 수 있는 초기화권만 골라 준다', () => {
  const banked = (id: string, at: number, over: object = {}) => event(id, at, { resetType: 'banked', ...over });
  const all = joined(readCatalog({ providers: { codex: { events: [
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
  assert.equal(w.asked.length, ROUND, '15분 안에는 다시 묻지 않는다');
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

test('한 AI만 다루는 곳과 예비 목록을 읽는다', () => {
  const list = readTracker('gemini-resets.com', { data: [
    post('1', NOW, { kind: 'reset', reset_type: 'full', scope: 'all', verification: 'curated' }), post('2', NOW, { kind: 'reset', reset_type: 'banked', usable_until: iso(NOW + DAY) }), post('3', NOW, { kind: 'policy', reset_type: null }), post('4 5', NOW), null,
  ] });
  assert.deepEqual(list.map((r) => [r.id, r.provider, r.type, r.scope, r.deadlines.map((d) => d.until), r.note, r.url, r.verification, r.source]), [
    ['1', 'gemini', 'regular', 'all', [], null, 'https://x.com/example/status/1', 'curated', 'gemini-resets.com'],
    ['2', 'gemini', 'banked', null, [iso(NOW + DAY)], null, 'https://x.com/example/status/2', 'upstream', 'gemini-resets.com'],
  ]);
  const claude = readTokenResets({ data: [
    spare('a', NOW, { event_type: 'banked_reset_grant', expires_at: iso(NOW + DAY), scope: { plans: ['max', 'pro', 'constructor'] }, summary: 'Made-up summary' }), spare('b', NOW, { event_type: 'quota_policy_change' }), spare('c', NOW, { status: 'retracted' }), spare('d', NOW, { provider: { slug: 'openai-codex' } }), spare('e', NOW, { slug: '../x' }),
  ] });
  assert.deepEqual(claude.map((r) => [r.id, r.type, r.scope, r.deadlines.length, r.note, r.url]), [['tokenresets-a', 'banked', 'Pro, Max', 1, null, 'https://tokenresets.com/events/made-up-a'], ['tokenresets-e', 'regular', null, 0, null, null]]);
});

test('AI마다 알려 주는 곳이 둘 이상이다', () => {
  for (const p of PROVIDER_IDS) assert.ok(SOURCE_IDS.filter((id) => SOURCES[id].covers.includes(p) && SOURCES[id].gives.includes('announced')).length >= 2, p);
  for (const p of PROVIDER_IDS) assert.ok(SOURCE_IDS.some((id) => SOURCES[id].covers.includes(p) && SOURCES[id].gives.includes('scheduled')), `${p}의 예고`);
});

test('클로드의 예고를 읽고, 해 준 소식이 나오면 뺀다', async (t) => {
  const promise = (over: object = {}) => ({ id: 'made-up', kind: 'usage_reset', event_status: 'announced', announced_at: iso(NOW), effective_at: null, audience: { plans: ['pro', 'max'] }, sources: [{ role: 'relay', url: 'https://x.com/example/status/8' }, { role: 'original', url: 'https://x.com/example/status/9', excerpt: 'Made-up post' }], url: 'https://clauderesets.com/resets/made-up', ...over });
  const read = (e: object | null) => readClaudeAhead({ data: { announced_reset: e } }).map((r) => [r.id, r.status, r.scheduledFor, r.scope, r.note, r.url]);
  assert.deepEqual(read(promise()), [['scheduled-9', 'scheduled', null, 'Pro, Max', null, 'https://x.com/example/status/9']]);
  assert.deepEqual(read(promise({ effective_at: iso(NOW + DAY), audience: { plans: 'all' }, sources: [] })), [['scheduled-made-up', 'scheduled', iso(NOW + DAY), 'all', null, 'https://clauderesets.com/resets/made-up']]);
  for (const e of [null, promise({ event_status: 'confirmed' }), promise({ kind: 'incident' }), promise({ announced_at: null, sources: [] })]) assert.deepEqual(read(e), []);
  assert.throws(() => readClaudeAhead({ data: {} }));
  const { w, clock, ask } = await start(t);
  w.events = { claude: [event('1', NOW - DAY)] };
  w.claude = promise({ effective_at: iso(NOW + 5 * HOUR) });
  const ids = async (at: number) => { clock.now = at; return (await ask('/v1/resets')).body.data.map((r: Reset) => r.id); };
  assert.deepEqual(await ids(NOW + HOUR), ['scheduled-9', '1']);
  w.events.claude!.push(event('2', NOW + 2 * HOUR));
  assert.deepEqual(await ids(NOW + 3 * HOUR), ['2', 'scheduled-9', '1'], '예고한 때보다 훨씬 앞선 것은 다른 초기화');
  w.events.claude!.push(event('9', NOW + 5 * HOUR));
  assert.deepEqual(await ids(NOW + 6 * HOUR), ['9', '2', '1']);
  w.claude = null;
  assert.deepEqual([await ids(NOW + 7 * HOUR), (await ask('/v1/status')).body.meta.sources.every((s: { ok: boolean }) => s.ok)], [['9', '2', '1'], true], '예고가 없어진 것은 고장이 아니다');
});

test('예비 목록은 원래 목록이 멈췄을 때만 나선다', () => {
  const main = readCatalog({ providers: { claude: { events: [event('1', NOW - 5 * DAY)] } } });
  const ids = (at: number, mainOk: boolean) => merge({ 'claude-resets.com': main, 'tokenresets.com': readTokenResets({ data: [spare('a', at)] }) }, { now: NOW, mainOk }).map((r) => r.id);
  assert.deepEqual(ids(NOW - HOUR, true), ['1'], '목록이 답하고 있으면 하루는 기다린다');
  assert.deepEqual(ids(NOW - 2 * DAY, true), ['tokenresets-a', '1'], '하루가 지나도 목록에 없으면 더한다');
  assert.deepEqual(ids(NOW - HOUR, false), ['tokenresets-a', '1'], '목록이 막혔으면 바로 더한다');
  assert.deepEqual(ids(NOW - 5 * DAY + 2 * HOUR, false), ['1'], '때가 조금 다른 같은 소식은 더하지 않는다');
});

test('정리된 목록이 막히면 원래 출처의 것으로 답하고, 돌아와도 번호가 같다', async (t) => {
  const { w, clock, ask } = await start(t);
  w.down = 'all';
  const none = await ask('/v1/status');
  assert.deepEqual([none.code, none.body.error.code, none.headers.get('retry-after')], [503, 'sources_unavailable', '120']);
  w.down = 'claude-resets.com';
  w.lists = { 'codex-resets.com': [post('1', NOW)], 'gemini-resets.com': [post('2', NOW)], 'grok.si-resets.com': [post('3', NOW)], 'musecode-resets.com': [post('4', NOW)], 'tokenresets.com': [spare('a', NOW)] };
  assert.equal((await ask('/v1/status')).code, 503, '막혔던 곳에 바로 또 묻지 않는다');
  clock.now += 2 * 60_000;
  const spared = (await ask('/v1/resets')).body;
  assert.deepEqual(spared.data.map((r: Reset) => [r.id, r.provider]), [['1', 'codex'], ['2', 'gemini'], ['3', 'grok'], ['4', 'muse'], ['tokenresets-a', 'claude']]);
  assert.deepEqual(spared.meta.sources.filter((s: { ok: boolean }) => !s.ok).map((s: { name: string }) => s.name), ['claude-resets.com']);
  w.down = '';
  w.events = { claude: [event('5', NOW)], codex: [event('1', NOW)], gemini: [event('2', NOW)], grok: [event('3', NOW)], muse: [event('4', NOW)] };
  clock.now += 15 * 60_000;
  assert.deepEqual((await ask('/v1/resets')).body.data.map((r: Reset) => [r.id, r.source]), ['1', '2', '3', '4', '5'].map((id) => [id, 'claude-resets.com']));
  w.down = 'claude-resets.com';
  clock.now += 15 * 60_000;
  const kept = (await ask('/v1/resets')).body;
  assert.deepEqual([kept.data.length, kept.meta.sources[0].ok, kept.meta.sources[0].updatedAt], [5, false, iso(NOW + 17 * 60_000)], '알던 것은 잊지 않는다');
  w.down = '';
  w.events = {};
  clock.now += 15 * 60_000;
  assert.equal((await ask('/v1/resets')).body.data.length, 5, '갑자기 빈 답이 오면 있던 것을 지킨다');
});

test('껐다 켰을 때 모든 곳이 막혀 있어도 적어 둔 것으로 답한다', async (t) => {
  const file = join(folder(t), 'deep', 'news.json');
  const one = await start(t, { file });
  one.w.events = { claude: [event('1', NOW)] };
  one.w.scheduled = post('2', NOW, { scheduled_for: iso(NOW + DAY) });
  assert.equal((await one.ask('/v1/resets')).body.data.length, 2);
  const two = await start(t, { file });
  two.w.down = 'all';
  const again = (await two.ask('/v1/resets')).body;
  assert.deepEqual([again.data.map((r: Reset) => r.id), again.meta.sources.every((s: { ok: boolean }) => !s.ok), again.meta.sources[0].updatedAt], [['1', 'scheduled-2'], true, iso(NOW)]);
  two.clock.now += 3 * DAY;
  assert.deepEqual((await two.ask('/v1/resets')).body.data.map((r: Reset) => r.id), ['1'], '오래된 예고는 뺀다');
  for (const broken of ['{', '{"shape":0}', '{"shape":1,"sources":{"claude-resets.com":{"at":1,"resets":[{"id":"1"}]}}}']) {
    writeFileSync(file, broken);
    const three = await start(t, { file });
    three.w.down = 'all';
    assert.equal((await three.ask('/v1/resets')).code, 503, broken);
  }
});

test('서버 없이 올려 둘 파일을 만들고, 모두 막혔으면 만들지 않는다', (t) => {
  const dir = folder(t);
  const [out, file] = [join(dir, 'site'), join(dir, 'news.json')];
  const build = (down: string) => spawnSync(process.execPath, ['--import', new URL('build-news.mjs', import.meta.url).href, 'src/build.ts', out], { cwd: new URL('..', import.meta.url), env: { ...process.env, CACHE: file, DOWN: down }, encoding: 'utf8' });
  const read = (name: string) => JSON.parse(readFileSync(join(out, name), 'utf8'));
  assert.equal(build('all').status, 1);
  assert.equal(existsSync(out), false);
  const made = build('tokenresets.com');
  assert.equal(made.status, 0, made.stderr);
  assert.deepEqual([read('v1/resets.json').data.map((r: Reset) => r.id), read('v1/resets.json').pagination], [['1', '2'], { total: 2, limit: 2, offset: 0, hasMore: false }]);
  assert.deepEqual(PROVIDER_IDS.map((p) => read(`v1/resets/${p}.json`).data.length), [1, 0, 0, 1, 0]);
  assert.deepEqual(read('v1/status.json').data.map((s: { usable: unknown[] }) => s.usable.length), [1, 0, 0, 0, 0]);
  assert.deepEqual(read('v1/status.json').meta.sources.map((s: { ok: boolean }) => s.ok), [true, true, true, true, true, false, true]);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(html, /<html lang="ko" data-files>[\s\S]*Content-Security-Policy" content="default-src 'none'; script-src 'self';/);
  assert.deepEqual(html.match(/connect-src 'self' ([^;]*);/)![1]!.split(' '), SOURCE_IDS.map((id) => new URL(SOURCES[id].url).origin), '화면이 물을 수 있는 곳은 출처뿐이다');
  for (const [, name] of html.matchAll(/(?:src|href)="([\w.]+)"/g)) assert.ok(existsSync(join(out, name!)), name);
  // 다음에 만들 때는 올라가 있는 cache.json에서 이어 갑니다.
  writeFileSync(file, readFileSync(join(out, 'cache.json')));
  assert.equal(build('claude-resets.com').status, 0);
  assert.deepEqual([read('v1/resets.json').data.length, read('v1/resets.json').meta.sources[0].ok], [2, false]);
});

test('올려 둔 화면은 열 때 출처에 바로 묻고, 막힌 곳은 올라가 있는 것을 쓴다', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const [out, file] = [join(folder(t), 'site'), join(folder(t), 'news.json')];
  const made = spawnSync(process.execPath, ['--import', new URL('build-news.mjs', import.meta.url).href, 'src/build.ts', out], { cwd: new URL('..', import.meta.url), env: { ...process.env, CACHE: file, DOWN: '' }, encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  const { live } = await import(pathToFileURL(join(out, 'live.js')).href);
  const built = JSON.parse(readFileSync(join(out, 'cache.json'), 'utf8')).sources['claude-resets.com'].at as number;
  const w = { down: [] as string[], asked: [] as string[] };
  const get = async (url: string) => {
    if (url === 'cache.json') return new Response(readFileSync(join(out, 'cache.json')));
    const { host, pathname } = new URL(url);
    w.asked.push(host);
    if (w.down.includes(host)) throw new TypeError('Failed to fetch');
    if (host === 'claude-resets.com') return Response.json({ providers: { claude: { events: [event('1', built - DAY), event('new', built + HOUR)] } } });
    return Response.json({ data: pathname.endsWith('/status') ? { scheduled_reset: host === 'codex-resets.com' ? { id: '7', reset_type: 'regular', announced_at: iso(built), scheduled_for: iso(built + DAY) } : null, announced_reset: null } : [] });
  };
  let steps = 0;
  const ask = async (now: number) => { w.asked = []; steps = 0; return (await live({ get, now, step: () => steps++ })) as { status: { provider: string; scheduled: Reset[] }[]; resets: Reset[]; sources: { name: string; ok: boolean; updatedAt: string }[] }; };
  const soon = await ask(built + 60_000);
  assert.deepEqual([w.asked, soon.resets.map((r) => r.id), soon.sources.every((s) => s.ok)], [[], ['1', '2'], true], '방금 받은 것이면 묻지 않는다');
  const later = await ask(built + 2 * HOUR);
  assert.deepEqual([new Set(w.asked), steps], [new Set(SOURCE_IDS), SOURCE_IDS.length], '답하는 곳마다 바로 보여 준다');
  assert.deepEqual([later.resets.map((r) => r.id), later.status[1]!.scheduled.length], [['new', 'scheduled-7', '1'], 1]);
  w.down = ['claude-resets.com'];
  const cut = await ask(built + 2 * HOUR);
  assert.deepEqual([cut.resets.map((r) => r.id), cut.sources.find((s) => s.name === 'claude-resets.com')], [['scheduled-7', '1', '2'], { ...later.sources[0]!, ok: false, updatedAt: iso(built) }]);
});

test('한꺼번에 물어도 출처에는 한 번만 묻고, 느리면 있던 것을 준다', async (t) => {
  const { w, clock, ask } = await start(t, { patience: 30 });
  w.events = { claude: [event('1', NOW)] };
  w.slow = 200;
  const first = await Promise.all([ask('/v1/status'), ask('/v1/resets'), ask('/v1/resets')]);
  assert.deepEqual([first.map((r) => r.code), w.asked.length], [[200, 200, 200], ROUND]);
  w.events = { claude: [event('1', NOW), event('2', NOW + HOUR)] };
  clock.now += HOUR;
  assert.equal((await ask('/v1/resets')).body.data.length, 1);
  await new Promise((r) => setTimeout(r, 260));
  assert.equal((await ask('/v1/resets')).body.data.length, 2);
  assert.equal(w.asked.length, 2 * ROUND);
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
