/** 소식을 다루는 AI들. 이름은 알림 같은 데 그대로 쓸 수 있게 두 말로 둡니다. */
export const PROVIDERS = {
  claude: { en: 'Claude', ko: '클로드' },
  codex: { en: 'Codex', ko: '코덱스' },
  gemini: { en: 'Gemini', ko: '제미나이' },
  grok: { en: 'Grok', ko: '그록' },
  muse: { en: 'Muse', ko: '뮤즈' },
} as const;
export type Provider = keyof typeof PROVIDERS;
export const PROVIDER_IDS = Object.keys(PROVIDERS) as Provider[];

export interface Deadline {
  /** 이 기한이 해당하는 요금제. 모두 같으면 null */
  scope: string | null;
  /** 언제까지 쓸 수 있는지 */
  until: string;
  conditions: string[];
}
/** 회사가 사용량을 정해진 때보다 일찍 채워 준 소식 하나 */
export interface Reset {
  id: string;
  provider: Provider;
  /** regular 저절로 채워지는 것 / banked 받아 두었다가 직접 쓰는 초기화권 */
  type: 'regular' | 'banked';
  /** announced 해 준 것 / scheduled 해 주겠다고 예고한 것 */
  status: 'announced' | 'scheduled';
  announcedAt: string;
  /** 예고한 때. 때를 알리지 않았거나 예고가 아니면 null */
  scheduledFor: string | null;
  /** 받는 요금제. 출처가 적은 말 그대로 */
  scope: string | null;
  /** 특정 모델의 사용량만 채워 주면 그 모델 */
  coverage: string | null;
  /** 초기화권을 쓸 수 있는 기한. 알려지지 않았으면 비어 있음 */
  deadlines: Deadline[];
  conditions: string[];
  title: { ko: string; en: string };
  /** 출처가 직접 정리한 요약 (영어). 지금은 클로드에만 있음 */
  note: string | null;
  /** 알린 글. 예비로 받은 클로드 소식은 TokenResets의 기록 페이지 */
  url: string | null;
  /** curated 출처가 확인한 것 / provisional 아직 확인 중 / upstream 다른 곳에서 저절로 가져온 것 */
  verification: 'curated' | 'provisional' | 'upstream';
  source: SourceId;
}
export interface Status {
  provider: Provider;
  name: { ko: string; en: string };
  /** 저절로 채워진 마지막 초기화 */
  lastReset: Reset | null;
  /** 예고만 하고 아직 해 줬는지 확인되지 않은 것 */
  scheduled: Reset[];
  /** 아직 쓸 수 있는 초기화권. 기한을 모르는 것은 알린 뒤 14일까지만 넣습니다. */
  usable: Reset[];
}

interface Source {
  url: string;
  /** 물을 주소. 여럿이면 모두 받아야 받은 것으로 봅니다. */
  api: string[];
  license: string | null;
  /** 이곳이 알려 주는 AI. 한 곳이 멈춰도 이어지도록 AI마다 두 곳씩 둡니다. */
  covers: Provider[];
  /** 해 준 소식을 주는지, 예고를 주는지 */
  gives: Reset['status'][];
}
export type SourceId = 'claude-resets.com' | 'clauderesets.com' | 'codex-resets.com' | 'gemini-resets.com' | 'grok.si-resets.com' | 'musecode-resets.com' | 'tokenresets.com';
export const SOURCES: Record<SourceId, Source> = {
  'claude-resets.com': { url: 'https://claude-resets.com/', api: ['https://claude-resets.com/api/resets'], license: 'CC BY 4.0', covers: PROVIDER_IDS, gives: ['announced'] },
  'codex-resets.com': { url: 'https://codex-resets.com/', api: ['https://codex-resets.com/api/v1/status', 'https://codex-resets.com/api/v1/resets?limit=100'], license: null, covers: ['codex'], gives: ['announced', 'scheduled'] },
  'gemini-resets.com': { url: 'https://gemini-resets.com/', api: ['https://gemini-resets.com/api/v1/status', 'https://gemini-resets.com/api/v1/resets?kind=all&limit=200'], license: 'CC BY 4.0', covers: ['gemini'], gives: ['announced', 'scheduled'] },
  'grok.si-resets.com': { url: 'https://grok.si-resets.com/', api: ['https://grok.si-resets.com/api/v1/status', 'https://grok.si-resets.com/api/v1/resets?kind=all&limit=200'], license: 'CC BY 4.0', covers: ['grok'], gives: ['announced', 'scheduled'] },
  'musecode-resets.com': { url: 'https://musecode-resets.com/', api: ['https://musecode-resets.com/api/v1/status', 'https://musecode-resets.com/api/v1/resets?kind=all&limit=200'], license: 'CC BY 4.0', covers: ['muse'], gives: ['announced', 'scheduled'] },
  'tokenresets.com': { url: 'https://tokenresets.com/', api: ['https://tokenresets.com/api/v1/events?provider=anthropic-claude&limit=100'], license: null, covers: ['claude'], gives: ['announced'] },
  // 이름이 비슷하지만 다른 곳입니다. 사람이 손으로 싣는 곳이라 예고만 씁니다.
  'clauderesets.com': { url: 'https://clauderesets.com/', api: ['https://clauderesets.com/api/v1/status'], license: 'MIT', covers: ['claude'], gives: ['scheduled'] },
};
export const SOURCE_IDS = Object.keys(SOURCES) as SourceId[];
/** 다섯 AI를 모두 정리해 둔 곳. 다른 곳의 것은 여기에 없는 새 소식만 더합니다. */
export const MAIN: SourceId = 'claude-resets.com';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
type Raw = Record<string, unknown>;
const object = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** 남이 쓴 글이라 눈에 보이지 않는 글자와 줄인 주소를 빼고, 길이를 제한합니다. */
const words = (v: unknown, max: number): string | null =>
  (typeof v === 'string' && v.replace(/https?:\/\/t\.co\/\w+/g, '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max)) || null;
const time = (v: unknown): string | null => {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d.*(Z|[+-]\d\d:\d\d)$/.test(v)) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
const ident = (v: unknown): string | null => (typeof v === 'string' && /^[\w.-]{1,64}$/.test(v) ? v : null);
const lines = (v: unknown): string[] => list(v).slice(0, 20).flatMap((s) => words(s, 300) ?? []);
function link(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 500 || !URL.canParse(v)) return null;
  const u = new URL(v);
  return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
}
/**
 * 출처가 직접 정리한 요약만 돌려줍니다. 목록의 설명은 클로드만 출처가 쓴 요약이고, 나머지는 X의 글을 옮긴 것이라 글쓴이의 것입니다.
 * 저절로 더해진 소식은 고치기 전까지 X의 글 그대로라고 하므로, 클로드도 사람이 말하는 투면 싣지 않습니다.
 */
const SPOKEN = /\b(we|us|our|i|my|me|you|your|let|enjoy|hello|hi|hey|thanks?)\b|[!?…@#]|\p{Extended_Pictographic}/iu;
function summary(provider: Provider, e: Raw): string | null {
  const text = provider === 'claude' && e.verification === 'curated' ? words(e.note, 600) : null;
  return text && !SPOKEN.test(text) ? text : null;
}
function titleOf(provider: Provider, type: Reset['type'], status: Reset['status'], coverage: string | null): Reset['title'] {
  const { ko, en } = PROVIDERS[provider];
  const only = coverage ? { ko: ` (${coverage} 모델만)`, en: ` (${coverage} only)` } : { ko: '', en: '' };
  if (type === 'banked') return status === 'scheduled' ? { ko: `${ko} 초기화권 예고${only.ko}`, en: `${en} banked reset announced ahead${only.en}` } : { ko: `${ko} 초기화권 지급${only.ko}`, en: `${en} banked reset granted${only.en}` };
  return status === 'scheduled' ? { ko: `${ko} 사용량 초기화 예고${only.ko}`, en: `${en} usage reset announced ahead${only.en}` } : { ko: `${ko} 사용량 초기화${only.ko}`, en: `${en} usage limits reset${only.en}` };
}

/** 다섯 AI의 목록을 읽습니다. 모르는 모양의 소식은 버리고 나머지만 씁니다. */
export function readCatalog(raw: unknown): Reset[] {
  const providers = object(object(raw)?.providers);
  if (!providers) throw new Error('모르는 모양의 답');
  return PROVIDER_IDS.flatMap((provider) =>
    list(object(providers[provider])?.events).flatMap((r): Reset[] => {
      const e = object(r);
      const [id, announcedAt] = [ident(e?.id), time(e?.date)];
      if (!e || !id || !announcedAt || e.kind !== 'reset') return []; // 한도만 올린 소식(policy)은 채워 준 것이 아닙니다.
      const type = e.resetType === 'banked' ? 'banked' : 'regular';
      const coverage = words(e.resetCoverage, 40);
      const until = time(e.usableUntil);
      const each = list(e.bankedDeadlines).slice(0, 20).flatMap((d): Deadline[] => {
        const o = object(d);
        const end = time(o?.usableUntil);
        return o && end ? [{ scope: words(o.scope, 200), until: end, conditions: lines(o.conditions) }] : [];
      });
      const verification = e.verification === 'curated' || e.verification === 'provisional' ? e.verification : 'upstream';
      return [{
        id, provider, type, status: 'announced', announcedAt, scheduledFor: null, scope: words(e.scope, 200), coverage,
        deadlines: [...(until ? [{ scope: null, until, conditions: [] }] : []), ...each].sort((a, b) => a.until.localeCompare(b.until)),
        conditions: lines(e.conditions), title: titleOf(provider, type, 'announced', coverage),
        note: summary(provider, e), url: link(e.url), verification, source: 'claude-resets.com',
      }];
    }),
  );
}
/** 한 AI만 다루는 곳들의 목록을 읽습니다. 모두 같은 모양입니다. 설명은 X의 글 그대로라 싣지 않습니다. */
export function readTracker(source: SourceId, raw: unknown): Reset[] {
  const provider = SOURCES[source].covers[0]!;
  const events = object(raw)?.data;
  if (!Array.isArray(events)) throw new Error('모르는 모양의 답');
  return events.flatMap((r): Reset[] => {
    const e = object(r);
    const [id, announcedAt] = [ident(e?.id), time(e?.announced_at)];
    if (!e || !id || !announcedAt || (e.kind ?? 'reset') !== 'reset') return [];
    const type = e.reset_type === 'banked' ? 'banked' : 'regular';
    const until = time(e.usable_until);
    return [{
      id, provider, type, status: 'announced', announcedAt, scheduledFor: null, scope: words(e.scope, 200), coverage: null, deadlines: until ? [{ scope: null, until, conditions: [] }] : [], conditions: [],
      title: titleOf(provider, type, 'announced', null), note: null, url: link(object(e.source)?.url), verification: e.verification === 'curated' || e.verification === 'provisional' ? e.verification : 'upstream', source,
    }];
  });
}
/** 한 AI만 다루는 곳의 예고와 목록을 함께 읽습니다. 예고는 곳마다 칸 이름이 조금 다릅니다. */
export function readWithAhead(source: SourceId, status: unknown, resets: unknown): Reset[] {
  const data = object(object(status)?.data);
  if (!data) throw new Error('모르는 모양의 답');
  const e = object(data.scheduled_reset);
  const ahead = e ? readTracker(source, { data: [{ id: e.id ?? e.tweet_id, reset_type: e.reset_type, announced_at: e.announced_at ?? e.observed_at, source: e.source ?? { url: e.tweet_url } }] }) : [];
  return [
    // 해 줬다는 소식도 같은 글의 번호로 올 수 있어서 구별합니다.
    ...ahead.map((r): Reset => ({ ...r, id: `scheduled-${r.id}`, status: 'scheduled', scheduledFor: time(e?.scheduled_for), title: titleOf(r.provider, r.type, 'scheduled', null) })),
    ...readTracker(source, resets),
  ];
}
const PLAN: Record<string, string> = { pro: 'Pro', max: 'Max', ultra: 'Ultra', team: 'Team', enterprise: 'Enterprise', 'any-paid': 'Paid plans' };
const plansOf = (v: unknown) => Object.keys(PLAN).filter((p) => list(v).includes(p)).map((p) => PLAN[p]).join(', ') || null;
/** 클로드의 예고를 읽습니다. 때를 따로 주지 않을 때가 있어서, 그때는 알린 글에서 보게 합니다. */
export function readClaudeAhead(raw: unknown): Reset[] {
  const data = object(object(raw)?.data);
  if (!data || !('announced_reset' in data)) throw new Error('모르는 모양의 답');
  const e = object(data.announced_reset);
  const post = object(list(e?.sources).find((x) => object(x)?.role === 'original'));
  const url = link(post?.url) ?? link(e?.url);
  const [id, announcedAt] = [ident(url?.match(/\/status\/(\d+)/)?.[1]) ?? ident(e?.id), time(e?.announced_at) ?? time(post?.posted_at)];
  if (!e || !id || !announcedAt || e.kind !== 'usage_reset' || e.event_status !== 'announced') return [];
  const plans = object(e.audience)?.plans;
  return [{
    id: `scheduled-${id}`, provider: 'claude', type: 'regular', status: 'scheduled', announcedAt, scheduledFor: time(e.effective_at), scope: plans === 'all' ? 'all' : plans === 'subscribers' ? 'Paid plans' : plansOf(plans), coverage: null,
    deadlines: [], conditions: [], title: titleOf('claude', 'regular', 'scheduled', null), note: null, url, verification: 'curated', source: 'clauderesets.com',
  }];
}
/** 클로드의 예비 목록을 읽습니다. 알린 글 대신 그곳의 기록 페이지를 가리킵니다. */
export function readTokenResets(raw: unknown): Reset[] {
  const events = object(raw)?.data;
  if (!Array.isArray(events)) throw new Error('모르는 모양의 답');
  return events.flatMap((r): Reset[] => {
    const e = object(r);
    const [id, announcedAt, slug] = [ident(e?.id), time(e?.announced_at), ident(e?.slug)];
    const type = e?.event_type === 'hard_reset' ? 'regular' : e?.event_type === 'banked_reset_grant' ? 'banked' : null;
    if (!e || !id || !announcedAt || !type || object(e.provider)?.slug !== 'anthropic-claude' || (e.status !== 'published' && e.status !== 'corrected')) return [];
    const until = time(e.expires_at);
    return [{
      id: `tokenresets-${id}`, provider: 'claude', type, status: 'announced', announcedAt, scheduledFor: null, scope: plansOf(object(e.scope)?.plans), coverage: null,
      deadlines: until ? [{ scope: null, until, conditions: [] }] : [], conditions: [], title: titleOf('claude', type, 'announced', null), note: null, url: slug && `https://tokenresets.com/events/${slug}`, verification: 'upstream', source: 'tokenresets.com',
    }];
  });
}
/**
 * 여러 곳의 소식을 합쳐 새것부터 늘어놓습니다. 정리해 둔 목록을 바탕으로 두고, 다른 곳에서는 그 목록의 마지막 소식보다 새것만 더합니다.
 * 목록에는 글 대신 알아챈 때로 적힌 것도 있어서, 번호가 달라도 때가 가까우면 같은 것으로 봅니다.
 */
export function merge(lists: Partial<Record<SourceId, Reset[]>>, { now, mainOk }: { now: number; mainOk: boolean }): Reset[] {
  const main = lists[MAIN] ?? [];
  const extra = SOURCE_IDS.filter((id) => id !== MAIN).flatMap((id) => {
    // TokenResets는 글의 번호를 주지 않고 같은 일을 다른 글의 때로 적기도 해서 넉넉히 봅니다. 목록이 답하고 있으면 하루는 그쪽을 기다립니다.
    const [apart, hold] = id === 'tokenresets.com' ? [6 * HOUR, mainOk ? DAY : 0] : [HOUR / 2, 0];
    return (lists[id] ?? []).filter((r) => {
      // 손으로 싣는 곳은 늦게 지울 수 있어서, 목록에 이미 해 준 소식이 있으면 예고를 뺍니다.
      if (r.status === 'scheduled') return id !== 'clauderesets.com' || !main.some((c) => c.provider === r.provider && c.announcedAt > r.announcedAt && (!r.scheduledFor || Date.parse(c.announcedAt) >= Date.parse(r.scheduledFor) - HOUR));
      const at = Date.parse(r.announcedAt);
      const newest = Math.max(0, ...main.filter((c) => c.provider === r.provider).map((c) => Date.parse(c.announcedAt)));
      return at - newest > apart && now - at >= hold && !main.some((c) => c.id === r.id);
    });
  });
  return [...main, ...extra].sort((a, b) => b.announcedAt.localeCompare(a.announcedAt) || a.id.localeCompare(b.id));
}
/** 한 곳의 답을 읽습니다. before는 그곳에서 전에 받은 것입니다. */
export function readSource(id: SourceId, raw: unknown[], before: Reset[] = []): Reset[] {
  const resets = id === 'claude-resets.com' ? readCatalog(raw[0]) : id === 'tokenresets.com' ? readTokenResets(raw[0]) : id === 'clauderesets.com' ? readClaudeAhead(raw[0]) : readWithAhead(id, raw[0], raw[1]);
  // 늘 소식이 있던 곳이 갑자기 비면 고장으로 보고, 있던 것을 지키게 합니다.
  if (!resets.length && before.some((r) => r.status === 'announced')) throw new Error('소식이 하나도 없음');
  return resets;
}
/** 한 곳에서 마지막으로 받은 것 */
export interface Kept { resets: Reset[]; at: number }
export interface SourceState {
  name: SourceId;
  url: string;
  license: string | null;
  /** 이곳이 알려 주는 AI */
  covers: Provider[];
  /** 해 준 소식을 주는지, 예고를 주는지 */
  gives: Reset['status'][];
  /** 마지막으로 물었을 때 받았는지 */
  ok: boolean;
  /** 마지막으로 제대로 받은 때 */
  updatedAt: string | null;
}
export interface Snapshot {
  resets: Reset[];
  sources: SourceState[];
}
/** 이보다 오래된 예고는 이미 지났을 수 있어서 보여 주지 않습니다. */
const OLD = 2 * DAY;
/** 곳마다 받아 둔 것을 하나로 합칩니다. ok는 지금 답하는 곳들입니다. */
export function snapshot(kept: Map<SourceId, Kept>, ok: Set<SourceId>, now: number): Snapshot {
  const lists = Object.fromEntries([...kept].map(([id, k]) => [id, now - k.at > OLD ? k.resets.filter((r) => r.status !== 'scheduled') : k.resets]));
  return {
    resets: merge(lists, { now, mainOk: ok.has(MAIN) }),
    sources: SOURCE_IDS.map((name) => {
      const [{ url, license, covers, gives }, k] = [SOURCES[name], kept.get(name)];
      return { name, url, license, covers, gives, ok: ok.has(name), updatedAt: k ? new Date(k.at).toISOString() : null };
    }),
  };
}
export function statusOf(all: Reset[], providers: Provider[], now: number): Status[] {
  const usable = (r: Reset) => (r.deadlines.length ? r.deadlines.some((d) => Date.parse(d.until) > now) : now - Date.parse(r.announcedAt) < 14 * DAY);
  return providers.map((provider) => {
    const mine = all.filter((r) => r.provider === provider);
    const done = mine.filter((r) => r.status === 'announced');
    return {
      provider, name: { ko: PROVIDERS[provider].ko, en: PROVIDERS[provider].en }, lastReset: done.find((r) => r.type === 'regular') ?? null,
      scheduled: mine.filter((r) => r.status === 'scheduled'), usable: done.filter((r) => r.type === 'banked' && usable(r)),
    };
  });
}
