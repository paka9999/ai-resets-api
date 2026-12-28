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
  /** 알린 글 */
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

export const SOURCES = {
  'claude-resets.com': { url: 'https://claude-resets.com/', api: 'https://claude-resets.com/api/resets', license: 'CC BY 4.0' },
  'codex-resets.com': { url: 'https://codex-resets.com/', api: 'https://codex-resets.com/api/v1/status', license: null },
} as const;
export type SourceId = keyof typeof SOURCES;
export const SOURCE_IDS = Object.keys(SOURCES) as SourceId[];

const DAY = 24 * 3600_000;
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
/** 코덱스의 예고와 마지막 초기화를 읽습니다. 글을 다시 싣는 조건이 적혀 있지 않은 곳이라 사실과 주소만 씁니다. */
export function readCodex(raw: unknown): Reset[] {
  const data = object(object(raw)?.data);
  if (!data) throw new Error('모르는 모양의 답');
  const one = (v: unknown, status: Reset['status']): Reset[] => {
    const e = object(v);
    const [id, announcedAt] = [ident(e?.id), time(e?.announced_at)];
    if (!e || !id || !announcedAt) return [];
    const type = e.reset_type === 'banked' ? 'banked' : 'regular';
    return [{
      // 해 줬다는 소식도 같은 글의 번호로 올 수 있어서 구별합니다.
      id: status === 'scheduled' ? `scheduled-${id}` : id, provider: 'codex', type, status, announcedAt, scheduledFor: status === 'scheduled' ? time(e.scheduled_for) : null,
      scope: null, coverage: null, deadlines: [], conditions: [], title: titleOf('codex', type, status, null), note: null, url: link(object(e.source)?.url), verification: 'upstream', source: 'codex-resets.com',
    }];
  };
  return [...one(data.scheduled_reset, 'scheduled'), ...one(data.latest_reset, 'announced')];
}
/** 두 곳의 소식을 합쳐 새것부터 늘어놓습니다. 같은 초기화가 두 곳에 있으면 설명이 많은 목록의 것을 씁니다. */
export function merge(catalog: Reset[], codex: Reset[]): Reset[] {
  const newest = Math.max(0, ...catalog.filter((r) => r.provider === 'codex').map((r) => Date.parse(r.announcedAt)));
  // 목록에는 글 대신 알아챈 때로 적힌 것도 있어서, 번호가 달라도 30분 안쪽이면 같은 것으로 봅니다.
  const extra = codex.filter((r) => r.status === 'scheduled' || (!catalog.some((c) => c.id === r.id) && Date.parse(r.announcedAt) - newest > 30 * 60_000));
  return [...catalog, ...extra].sort((a, b) => b.announcedAt.localeCompare(a.announcedAt) || a.id.localeCompare(b.id));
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
