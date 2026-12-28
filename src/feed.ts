import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAIN, merge, PROVIDER_IDS, readCatalog, readCodex, readTokenResets, readTracker, SOURCE_IDS, SOURCES, type Provider, type Reset, type SourceId } from './resets.ts';

const EVERY = 15 * 60_000;
const AGAIN = 2 * 60_000;
const MOST = 5 * 1024 * 1024;
/** 이보다 오래된 예고는 이미 지났을 수 있어서 보여 주지 않습니다. */
const OLD = 2 * 24 * 3600_000;
/** 적어 둔 것의 모양이 바뀌면 올립니다. 다른 판이 적은 것은 읽지 않습니다. */
const SHAPE = 1;
const READ: Record<SourceId, (...raw: unknown[]) => Reset[]> = {
  'claude-resets.com': readCatalog, 'codex-resets.com': readCodex, 'tokenresets.com': readTokenResets,
  'gemini-resets.com': (raw) => readTracker('gemini-resets.com', raw), 'grok.si-resets.com': (raw) => readTracker('grok.si-resets.com', raw), 'musecode-resets.com': (raw) => readTracker('musecode-resets.com', raw),
};

export interface SourceState {
  name: SourceId;
  url: string;
  license: string | null;
  /** 이곳이 알려 주는 AI */
  covers: Provider[];
  /** 마지막으로 물었을 때 받았는지 */
  ok: boolean;
  /** 마지막으로 제대로 받은 때 */
  updatedAt: string | null;
}
export interface Snapshot {
  resets: Reset[];
  sources: SourceState[];
}
interface Kept { resets: Reset[]; at: number }
interface Options {
  get?: typeof fetch;
  /** 가진 것이 있으면 새것을 이만큼만 기다리고, 늦으면 있던 것을 줍니다. */
  patience?: number;
  /** 받은 것을 적어 둘 파일. 껐다 켰을 때 출처가 막혀 있어도 답할 수 있습니다. */
  file?: string | null;
}

/** 여러 곳에서 소식을 받아 둡니다. 누가 물을 때만, 그것도 곳마다 15분에 한 번만 가져와서 출처에 부담을 주지 않습니다. */
export class Feed {
  #get: typeof fetch;
  #patience: number;
  #file: string | null;
  #kept: Map<SourceId, Kept>;
  #next = new Map<SourceId, number>();
  /** 켜진 뒤에 물어서 받은 곳 */
  #ok = new Set<SourceId>();
  #busy: Promise<unknown> | null = null;
  constructor({ get = fetch, patience = 3000, file = null }: Options = {}) {
    this.#get = get;
    this.#patience = patience;
    this.#file = file;
    this.#kept = file ? load(file) : new Map();
  }

  /** 아직 아무것도 받지 못했으면 null */
  async read(now = Date.now()): Promise<Snapshot | null> {
    const due = SOURCE_IDS.filter((id) => (this.#next.get(id) ?? 0) <= now);
    if (due.length && !this.#busy) this.#busy = Promise.all(due.map((id) => this.#ask(id, now))).then((got) => { if (got.includes(true)) this.#save(); }).finally(() => (this.#busy = null));
    if (this.#busy) {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise((r) => (timer = setTimeout(r, this.#patience)));
      await (this.#kept.size ? Promise.race([this.#busy, late]) : this.#busy);
      clearTimeout(timer);
    }
    if (!this.#kept.size) return null;
    const lists = Object.fromEntries([...this.#kept].map(([id, k]) => [id, now - k.at > OLD ? k.resets.filter((r) => r.status !== 'scheduled') : k.resets]));
    return {
      resets: merge(lists, { now, mainOk: this.#ok.has(MAIN) }),
      sources: SOURCE_IDS.map((name) => {
        const [{ url, license, covers }, kept] = [SOURCES[name], this.#kept.get(name)];
        return { name, url, license, covers, ok: this.#ok.has(name), updatedAt: kept ? new Date(kept.at).toISOString() : null };
      }),
    };
  }
  async #ask(id: SourceId, now: number): Promise<boolean> {
    this.#next.set(id, now + EVERY);
    try {
      const raw = await Promise.all(SOURCES[id].api.map(async (url) => {
        const r = await this.#get(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json', 'user-agent': 'ai-resets-api' }, redirect: 'error' });
        if (!r.ok) throw new Error(`답이 ${r.status}`);
        return JSON.parse(await body(r)) as unknown;
      }));
      const resets = READ[id](...raw);
      // 늘 소식이 있던 곳이 갑자기 비면 고장으로 보고, 있던 것을 지킵니다.
      if (!resets.length && this.#kept.get(id)?.resets.length) throw new Error('소식이 하나도 없음');
      this.#kept.set(id, { resets, at: now });
      this.#ok.add(id);
      return true;
    } catch (e) {
      this.#next.set(id, now + AGAIN);
      this.#ok.delete(id);
      console.error(`${id}에서 받지 못했습니다:`, (e as Error).message.slice(0, 200));
      return false;
    }
  }
  #save() {
    if (!this.#file) return;
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      // 적다가 꺼져도 앞의 것이 남도록 다 적은 뒤에 바꿉니다.
      writeFileSync(`${this.#file}.new`, JSON.stringify({ shape: SHAPE, sources: Object.fromEntries(this.#kept) }));
      renameSync(`${this.#file}.new`, this.#file);
    } catch (e) {
      console.error('받은 소식을 적어 두지 못했습니다:', (e as Error).message.slice(0, 200));
    }
  }
}
/** 받은 것을 적어 두는 곳. CACHE로 바꾸고, CACHE=off면 적지 않습니다. */
export const savedAt = (): string | null => (process.env.CACHE === 'off' ? null : process.env.CACHE || fileURLToPath(new URL('../.cache/news.json', import.meta.url)));
function load(file: string): Map<SourceId, Kept> {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { shape?: unknown; sources?: Partial<Record<SourceId, Kept>> };
    if (saved.shape !== SHAPE) return new Map();
    const right = (k: Kept | undefined): k is Kept => typeof k?.at === 'number' && Array.isArray(k.resets) && k.resets.every((r) => typeof r?.id === 'string' && PROVIDER_IDS.includes(r.provider) && !Number.isNaN(Date.parse(r.announcedAt)) && Array.isArray(r.deadlines));
    return new Map(SOURCE_IDS.flatMap((id): [SourceId, Kept][] => { const k = saved.sources?.[id]; return right(k) ? [[id, k]] : []; }));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('적어 둔 소식을 읽지 못해서 새로 받습니다:', (e as Error).message.slice(0, 200));
    return new Map();
  }
}
async function body(r: Response): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const b of r.body ?? []) {
    if ((size += b.length) > MOST) throw new Error('답이 너무 큼');
    parts.push(b);
  }
  return Buffer.concat(parts).toString('utf8');
}
