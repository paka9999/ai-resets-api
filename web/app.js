// API가 주는 답만으로 그리는 화면입니다. 남이 쓴 글이 섞여 있으므로 글자로만 넣고 HTML로는 넣지 않습니다.
const DAY = 24 * 3600_000;
const SPAN = 90;
const PAGE = 10;

const TEXT = {
  ko: {
    other: 'English', spec: 'API 설명서', name: 'AI 초기화 소식',
    answer: (n) => (n ? `지금 쓸 수 있는 초기화권이 ${n}개 있어요` : '지금 쓸 수 있는 초기화권은 없어요'),
    what: '초기화권은 받아 두었다가 필요할 때 직접 써서 사용량을 다시 채우는 거예요. 받는 요금제와 기한은 회사가 정해요.',
    credit: (name) => `${name} 초기화권`, only: (m) => `${m} 모델의 사용량만 채워요`, granted: (d) => `${d}에 나눠 줬어요`,
    until: (d) => `${d}까지`, ended: (d) => `${d}에 끝났어요`, everyone: '모든 이용자', unknown: '기한은 알려지지 않았어요',
    days: (n) => [`${n}일`, '남았어요'], hours: (n) => [`${n}시간`, '남았어요'], noDate: ['?', '기한 모름'], post: '알린 글 보기',
    planned: (d) => `${d}에 해 준다고 했어요`, plannedPast: (d) => `${d}에 해 준다고 했고, 아직 확인되지 않았어요`, plannedOpen: '때는 알린 글에서 확인하세요',
    ahead: '예정된 초기화', noAhead: '지금 예고된 초기화는 없어요. 회사가 미리 알리면 여기에 날짜가 나와요.', often: '예고 없이 바로 채워 주는 때도 많아요. 클로드는 지금까지 대부분 그랬어요.',
    lanes: `최근 ${SPAN}일 동안 채워 준 날`, regular: '저절로 채워짐', banked: '초기화권 지급', today: '오늘', last: (r) => `마지막 소식 ${r}`, never: '아직 소식이 없어요', count: (n) => `${n}번`,
    lane: (name, n) => `${name}, 최근 ${SPAN}일 동안 ${n}번`,
    news: '모든 소식', filter: 'AI 고르기', all: '전체', more: '더 보기', empty: '아직 소식이 없어요', address: '이 목록을 JSON으로 받는 주소', copy: '복사', copied: '복사했어요', open: 'JSON 열기',
    failed: '소식을 가져오지 못했어요', why: '자료를 주는 곳에 지금 닿지 않아요. 잠시 뒤에 다시 해 보세요.', retry: '다시 가져오기',
    credit1: '자료: ', credit2: '비공식 도구예요. 소식이 틀리거나 늦을 수 있으니 중요한 것은 알린 글에서 확인하세요.', zone: (z) => `때는 이 기기의 시간대(${z})로 보여요.`,
    stale: (names, d) => (d ? `${names} 소식은 지금 새로 받지 못하고 있어요. ${d}까지 받은 것을 보여 주고 있어요.` : `${names} 소식은 아직 받지 못했어요.`),
  },
  en: {
    other: '한국어', spec: 'API reference', name: 'AI usage resets',
    answer: (n) => (n ? `${n} banked reset${n > 1 ? 's' : ''} you can use now` : 'No banked resets to use right now'),
    what: 'A banked reset is a credit you keep and apply yourself when you want your limits refilled. Each company decides which plans get one and until when.',
    credit: (name) => `${name} banked reset`, only: (m) => `Refills ${m} usage only`, granted: (d) => `Granted ${d}`,
    until: (d) => `until ${d}`, ended: (d) => `ended ${d}`, everyone: 'Everyone', unknown: 'No deadline was announced',
    days: (n) => [n, `day${n === 1 ? '' : 's'} left`], hours: (n) => [n, `hour${n === 1 ? '' : 's'} left`], noDate: ['?', 'deadline unknown'], post: 'Read the post',
    planned: (d) => `Announced for ${d}`, plannedPast: (d) => `Announced for ${d}, not confirmed yet`, plannedOpen: 'See the post for the time',
    ahead: 'Announced ahead', noAhead: 'No reset has been announced ahead right now. When a company gives a date, it shows here.', often: 'Many resets come without notice. So far, most of Claude\'s have.',
    lanes: `Resets in the last ${SPAN} days`, regular: 'Limits refilled', banked: 'Banked reset granted', today: 'Today', last: (r) => `Latest ${r}`, never: 'Nothing yet', count: (n) => `${n}×`,
    lane: (name, n) => `${name}, ${n} in the last ${SPAN} days`,
    news: 'All news', filter: 'Choose an AI', all: 'All', more: 'Show more', empty: 'Nothing here yet', address: 'Get this list as JSON', copy: 'Copy', copied: 'Copied', open: 'Open JSON',
    failed: 'The news could not be loaded', why: 'The sources can\'t be reached right now. Try again in a few minutes.', retry: 'Try again',
    credit1: 'Data: ', credit2: 'Unofficial. News can be wrong or late, so check the post itself for anything important.', zone: (z) => `Times are in this device's time zone (${z}).`,
    stale: (names, d) => (d ? `${names}: no fresh news right now. Showing what was received up to ${d}.` : `${names}: no news received yet.`),
  },
};

const $ = (id) => document.getElementById(id);
const el = (tag, props, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter((k) => k !== null));
  return e;
};
const store = { get: () => { try { return localStorage.getItem('lang'); } catch { return null; } }, set: (v) => { try { localStorage.setItem('lang', v); } catch { /* 저장을 막아 둔 브라우저 */ } } };
const asked = new URLSearchParams(location.search).get('lang') ?? store.get() ?? navigator.language;
let lang = asked.startsWith('ko') ? 'ko' : 'en';
/** 서버 없이 파일로 올려 둔 화면인지. 그때는 전체 목록을 한 번 받아서 여기서 고릅니다. */
const FILES = 'files' in document.documentElement.dataset;
let every = [];
let provider = null;
let status = null;
let recent = [];
let shown = [];
let turn = 0;
/** 출처에 바로 묻는 중인지. 답이 오기 전에는 소식이 늦다고 말하지 않습니다. */
let asking = false;

const t = () => TEXT[lang];
const format = (at, options) => new Intl.DateTimeFormat(lang === 'ko' ? 'ko-KR' : 'en-US', options).format(new Date(at));
const sameYear = (at) => new Date(at).getFullYear() === new Date().getFullYear();
const moment = (at) => format(at, { ...(sameYear(at) ? {} : { year: 'numeric' }), month: lang === 'ko' ? 'long' : 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const date = (at) => format(at, { ...(sameYear(at) ? {} : { year: 'numeric' }), month: lang === 'ko' ? 'long' : 'short', day: 'numeric' });
function ago(at) {
  const s = Math.max(0, Date.now() - Date.parse(at)) / 1000;
  const [n, unit] = s < 3600 ? [s / 60, 'minute'] : s < 86400 ? [s / 3600, 'hour'] : [s / 86400, 'day'];
  return new Intl.RelativeTimeFormat(lang, { numeric: 'always' }).format(-Math.max(1, Math.floor(n)), unit);
}
const get = async (path) => {
  const r = await fetch(path);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
/** 받는 요금제. 출처가 적은 말 그대로 두고, 모두라는 말만 옮깁니다. */
const plans = (s) => (!s || /^(all|everyone)$/i.test(s) ? t().everyone : s);
const link = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });

function ticket(r, name) {
  const now = Date.now();
  const ends = r.deadlines.map((d) => ({ ...d, at: Date.parse(d.until) }));
  const alive = ends.filter((d) => d.at > now);
  const left = alive[0] ? alive[0].at - now : null;
  const rows = [...alive, ...ends.filter((d) => d.at <= now)].map((d) => el('li', { className: d.at > now ? '' : 'past' },
    el('b', { textContent: plans(d.scope ?? r.scope) }),
    el('time', { dateTime: d.until, textContent: d.at > now ? t().until(moment(d.until)) : t().ended(date(d.until)) }),
    d.at > now && d.conditions.length ? el('small', { lang: 'en', textContent: d.conditions.join(' ') }) : null));
  if (!rows.length) rows.push(el('li', {}, el('b', { textContent: plans(r.scope) }), el('span', { textContent: t().unknown })));
  if (r.conditions.length) rows.push(el('li', {}, el('small', { lang: 'en', textContent: r.conditions.join(' ') })));
  const [big, small] = left === null ? t().noDate : left < 2 * DAY ? t().hours(Math.max(1, Math.floor(left / 3600_000))) : t().days(Math.floor(left / DAY));
  return el('article', { className: 'ticket' },
    el('div', {}, el('h2', { textContent: t().credit(name) }), el('p', { textContent: r.coverage ? t().only(r.coverage[0].toUpperCase() + r.coverage.slice(1)) : t().granted(date(r.announcedAt)) }), el('ul', {}, ...rows)),
    el('div', { className: 'stub' }, el('p', {}, el('b', { textContent: big }), small), r.url ? link(r.url, t().post) : null));
}
function notice(r) {
  const when = r.scheduledFor;
  return el('p', { className: 'notice' }, el('b', { textContent: r.title[lang] }), el('span', { textContent: !when ? t().plannedOpen : Date.parse(when) > Date.now() ? t().planned(moment(when)) : t().plannedPast(moment(when)) }), r.url ? link(r.url, t().post) : null);
}

/** 석 달을 한 줄로 보여 줍니다. 자리는 오늘까지 며칠 남았는지로 정합니다. */
function lanes() {
  const end = Date.now();
  const place = (at) => `${(1 - (end - at) / (SPAN * DAY)) * 100}%`;
  const months = [];
  for (let d = new Date(end), m = new Date(d.getFullYear(), d.getMonth(), 1); m.getTime() > end - SPAN * DAY; m = new Date(m.getFullYear(), m.getMonth() - 1, 1)) months.push(m.getTime());
  const put = (e, at) => { e.style.left = place(at); return e; };
  const head = el('div', { className: 'lane months', ariaHidden: 'true' }, el('div', {},
    ...months.filter((m) => end - m > SPAN * DAY * 0.12).map((m) => put(el('span', { textContent: format(m, { month: lang === 'ko' ? 'long' : 'short' }) }), m)), el('span', { textContent: t().today })));
  return [head, ...status.map((s) => {
    const mine = recent.filter((r) => r.provider === s.provider && r.status === 'announced');
    const latest = mine[0] ?? s.lastReset;
    const marks = el('div', { className: 'marks' }, ...months.map((m) => put(el('i', { className: 'month' }), m)),
      ...mine.toReversed().map((r) => { const e = put(el('span', { className: `mark ${r.type}` }), Date.parse(r.announcedAt)); e.dataset.tip = `${moment(r.announcedAt)}  ${t()[r.type]}`; return e; }));
    const track = el('div', { className: 'track', role: 'img', ariaLabel: t().lane(s.name[lang], mine.length) }, marks);
    track.addEventListener('pointermove', (e) => near(track, e.clientX));
    track.addEventListener('pointerleave', () => near(null));
    return el('div', { className: 'lane' }, el('div', {}, el('h3', { textContent: s.name[lang] }), el('p', { textContent: latest ? t().last(ago(latest.announcedAt)) : t().never })), track, el('b', { textContent: t().count(mine.length) }));
  })];
}
/** 가리킨 곳에서 가장 가까운 소식의 때를 띄웁니다. */
function near(track, x) {
  document.querySelector('.mark.near')?.classList.remove('near');
  const marks = track ? [...track.querySelectorAll('.mark')].map((e) => { const b = e.getBoundingClientRect(); return { e, b, off: Math.abs(b.left + b.width / 2 - x) }; }).sort((a, b) => a.off - b.off) : [];
  const hit = marks[0] && marks[0].off < 14 ? marks[0] : null;
  $('tip').hidden = !hit;
  if (!hit) return;
  hit.e.classList.add('near');
  $('tip').textContent = hit.e.dataset.tip;
  const half = $('tip').offsetWidth / 2 + 8;
  $('tip').style.left = `${Math.min(Math.max(hit.b.left + hit.b.width / 2, half), document.documentElement.clientWidth - half)}px`;
  $('tip').style.top = `${track.getBoundingClientRect().top + scrollY}px`;
}

const query = (offset = 0) => FILES ? `v1/resets${provider ? `/${provider}` : ''}.json` : `v1/resets?${provider ? `provider=${provider}&` : ''}limit=${PAGE}${offset ? `&offset=${offset}` : ''}`;
function row(r) {
  const inside = [el('span', { className: `mark ${r.type}`, ariaHidden: 'true' }), el('time', { dateTime: r.announcedAt, textContent: moment(r.announcedAt) }), el('b', { textContent: r.title[lang] }), el('small', { lang: 'en', textContent: r.scope ? plans(r.scope) : '' })];
  return el('li', {}, r.url ? el('a', { href: r.url, target: '_blank', rel: 'noreferrer' }, ...inside) : el('div', {}, ...inside));
}
async function load(more = false) {
  const mine = ++turn;
  const from = more ? shown.length : 0;
  const mineOnly = every.filter((r) => !provider || r.provider === provider);
  const page = FILES ? { data: mineOnly.slice(from, from + PAGE), pagination: { hasMore: from + PAGE < mineOnly.length } } : await get(query(from));
  if (mine !== turn) return; // 그사이 다른 AI를 골랐습니다.
  shown = more ? [...shown, ...page.data] : page.data;
  $('more').hidden = !page.pagination.hasMore;
  news();
}
function news() {
  $('news-title').textContent = t().news;
  for (const b of $('filters').children) b.ariaPressed = String((b.value || null) === provider);
  $('list').replaceChildren(...(shown.length ? shown.map(row) : [el('li', {}, el('div', {}, '', '', t().empty))]));
  $('more').textContent = t().more;
  $('api-label').textContent = t().address;
  $('address').textContent = new URL(query(), location.href).href;
  $('copy').textContent = t().copy;
  Object.assign($('open'), { href: query(), textContent: t().open });
}

/** 알려 주는 곳이 모두 멈춘 AI를, 마지막으로 받은 때끼리 묶습니다. 한 곳이라도 답하면 넣지 않습니다. */
function stale(sources) {
  const groups = new Map();
  for (const s of status) {
    const from = sources.filter((x) => x.covers.includes(s.provider) && x.gives.includes('announced'));
    if (from.some((x) => x.ok && Date.now() - Date.parse(x.updatedAt) < DAY / 4)) continue;
    const at = from.map((x) => x.updatedAt).filter(Boolean).sort().at(-1) ?? '';
    groups.set(at, [...(groups.get(at) ?? []), s.name[lang]]);
  }
  return [...groups];
}
function credits(sources) {
  const credit = el('p', {}, t().credit1);
  sources.forEach((s, i) => credit.append(i ? ', ' : '', link(s.url, s.name), s.license ? ` (${s.license})` : ''));
  $('credit').replaceChildren(credit, el('p', { textContent: `${t().credit2} ${t().zone(Intl.DateTimeFormat().resolvedOptions().timeZone)}` }),
    ...(asking ? [] : stale(sources)).map(([at, names]) => el('p', { textContent: t().stale(names.join(', '), at && moment(at)) })));
}
function draw(sources) {
  document.documentElement.lang = lang;
  document.title = $('name').textContent = t().name;
  $('spec').textContent = t().spec;
  Object.assign($('lang'), { textContent: t().other, lang: lang === 'ko' ? 'en' : 'ko' });
  if (!status) return;
  const usable = status.flatMap((s) => s.usable.map((r) => ticket(r, s.name[lang])));
  $('answer').textContent = t().answer(usable.length);
  $('what').textContent = t().what;
  // 가까운 것부터, 때를 알리지 않은 것은 뒤에 둡니다.
  const due = (r) => (r.scheduledFor ? Date.parse(r.scheduledFor) : Number.MAX_VALUE);
  const ahead = status.flatMap((s) => s.scheduled).sort((a, b) => due(a) - due(b));
  $('ahead-title').textContent = t().ahead;
  $('notices').replaceChildren(...(ahead.length ? ahead.map(notice) : [el('p', { textContent: t().noAhead })]), el('small', { textContent: t().often }));
  $('tickets').replaceChildren(...usable);
  $('days-title').textContent = t().lanes;
  $('legend').replaceChildren(...['regular', 'banked'].map((k) => el('span', {}, el('i', { className: `mark ${k}` }), t()[k])));
  $('lanes').replaceChildren(...lanes());
  credits(sources);
  $('filters').ariaLabel = t().filter;
  $('filters').replaceChildren(...[null, ...status].map((s) => {
    const b = el('button', { type: 'button', value: s?.provider ?? '', textContent: s ? s.name[lang] : t().all });
    b.addEventListener('click', () => { provider = b.value || null; news(); load().catch(failed); });
    return b;
  }));
  news();
  $('ahead').hidden = $('days').hidden = $('news').hidden = false;
}
function failed(e) {
  console.error(e);
  status = null;
  $('ahead').hidden = $('days').hidden = $('news').hidden = true;
  $('answer').textContent = t().failed;
  $('what').textContent = t().why;
  const again = el('button', { id: 'retry', type: 'button', textContent: t().retry });
  again.addEventListener('click', start);
  $('tickets').replaceChildren(again);
}
let sources = [];
/** 올라가 있는 파일은 몇 시간 전 것일 수 있어서, 먼저 그려 놓고 출처에서 바로 받아 바꿉니다. */
async function refresh() {
  try {
    const { live } = await import('./live.js');
    const last = await live({ step: take });
    asking = false;
    take(last);
  } catch (e) {
    console.error(e);
    asking = false;
    credits(sources);
  }
}
/** 새로 받은 것으로 바꿉니다. 달라진 것이 없으면 화면을 다시 그리지 않습니다. */
function take(now) {
  const same = JSON.stringify([now.status, now.resets]) === JSON.stringify([status, every]);
  [status, every, sources] = [now.status, now.resets, now.sources];
  if (same) return credits(sources);
  const mine = every.filter((r) => !provider || r.provider === provider);
  recent = every.filter((r) => Date.now() - Date.parse(r.announcedAt) <= SPAN * DAY);
  shown = mine.slice(0, Math.max(PAGE, shown.length));
  $('more').hidden = shown.length >= mine.length;
  draw(sources);
}
async function start() {
  $('main').ariaBusy = 'true';
  try {
    const since = new Date(Date.now() - SPAN * DAY).toISOString();
    const [now, days] = await Promise.all(FILES ? [get('v1/status.json'), get('v1/resets.json')] : [get('v1/status'), get(`v1/resets?since=${since}&limit=200`)]);
    // 파일은 만든 뒤에 기한이 지났을 수 있습니다.
    status = now.data.map((s) => ({ ...s, usable: s.usable.filter((r) => !r.deadlines.length || r.deadlines.some((d) => Date.parse(d.until) > Date.now())) }));
    [every, recent, sources] = [days.data, days.data.filter((r) => r.announcedAt >= since), now.meta.sources];
    await load();
    asking = FILES;
    draw(sources);
    if (FILES) refresh();
  } catch (e) { failed(e); }
  $('main').ariaBusy = 'false';
}

$('lang').addEventListener('click', () => { lang = lang === 'ko' ? 'en' : 'ko'; store.set(lang); status ? draw(sources) : start(); });
$('more').addEventListener('click', () => load(true).catch(failed));
$('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('address').textContent); $('copy').textContent = t().copied; } catch { getSelection().selectAllChildren($('address')); }
});
draw([]);
start();
