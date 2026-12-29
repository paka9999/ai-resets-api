import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { Feed, savedAt } from './feed.ts';
import { PROVIDER_IDS, SOURCES, statusOf, type Reset } from './resets.ts';
import { POLICY } from './server.ts';

// 서버 없이 올려 둘 수 있는 화면과 JSON을 만듭니다. 답의 모양은 서버의 것과 같습니다.
const out = process.argv[2] ?? 'dist';
const readme = 'https://github.com/paka9999/ai-resets-api#readme';
const file = savedAt();
const now = Date.now();
const news = await new Feed({ patience: 60_000, file }).read(now);
// 한 곳에서도 새로 받지 못했으면, 올라가 있는 것을 그대로 두도록 여기서 멈춥니다.
if (!news?.sources.some((s) => s.ok)) {
  console.error('어느 곳에서도 새로 받지 못해서 만들지 않았습니다.');
  process.exit(1);
}

const put = (name: string, text: string) => writeFileSync(join(out, name), text);
const answer = (name: string, value: object) => put(name, `${JSON.stringify({ ...value, meta: { version: 'v1', sources: news.sources } }, null, 2)}\n`);
const all = (data: Reset[]) => ({ data, pagination: { total: data.length, limit: data.length, offset: 0, hasMore: false } });
mkdirSync(join(out, 'v1/resets'), { recursive: true });
answer('v1/status.json', { data: statusOf(news.resets, PROVIDER_IDS, now) });
answer('v1/resets.json', all(news.resets));
for (const id of PROVIDER_IDS) answer(`v1/resets/${id}.json`, all(news.resets.filter((r) => r.provider === id)));
// 다음에 만들 때 막힌 곳이 있으면 여기 있는 것을 이어서 씁니다.
if (file) copyFileSync(file, join(out, 'cache.json'));

let html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const swap = (from: string, to: string) => {
  if (html.split(from).length !== 2) throw new Error(`화면에서 바꿀 곳을 찾지 못함: ${from}`);
  html = html.replace(from, to);
};
swap('<html lang="ko">', '<html lang="ko" data-files>');
// 올려 둔 화면은 열 때 출처에 바로 묻습니다. 그곳들만 열어 둡니다.
const from = new Set(Object.values(SOURCES).flatMap((s) => s.api.map((url) => new URL(url).origin)));
const policy = POLICY.replace(/; frame-ancestors [^;]*/, '').replace("connect-src 'self'", `connect-src 'self' ${[...from].join(' ')}`);
swap('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${policy}">\n<meta name="referrer" content="no-referrer">`);
swap('href="openapi.json"', `href="${readme}"`);
put('index.html', html);
put('resets.js', stripTypeScriptTypes(readFileSync(new URL('resets.ts', import.meta.url), 'utf8')));
for (const name of ['app.js', 'live.js', 'style.css']) copyFileSync(new URL(`../web/${name}`, import.meta.url), join(out, name));
console.log(`만들었습니다: ${out} (소식 ${news.resets.length}개, 받은 곳 ${news.sources.filter((s) => s.ok).length}/${news.sources.length})`);
